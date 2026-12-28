import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import multer from "multer";
import sharp from "sharp";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";

const app = express();
if (process.env.JWT_SECRET && Buffer.byteLength(process.env.JWT_SECRET) < 32)
  throw new Error("JWT_SECRET must contain at least 32 bytes.");
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET)
  throw new Error("Set JWT_SECRET before starting in production.");
const secret = process.env.JWT_SECRET || randomBytes(48);
const User = mongoose.model("User", {
  email: { type: String, unique: true },
  hash: String,
});
const Task = mongoose.model("Task", {
  owner: String,
  title: String,
  done: { type: Boolean, default: false },
  image: String,
});
await mongoose.connect(
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/daymark",
);
await User.init();

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: { directives: { imgSrc: ["'self'", "data:", "blob:"] } } }));
if (process.env.NODE_ENV !== "test") {
  app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 500, standardHeaders: "draft-8", legacyHeaders: false }));
  app.use(["/api/login", "/api/register"], rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false }));
}
app.use(express.json({ limit: "16kb" }));
app.post(["/api/register", "/api/login"], async (req, res) => {
  const rawEmail = req.body?.email;
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  const password = req.body?.password;
  if (
    !/^\S+@\S+\.\S+$/.test(email) ||
    email.length > 254 ||
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  )
    return res
      .status(400)
      .send("Enter a valid email and a password of 8–72 bytes.");
  let user;
  if (req.path === "/api/register") {
    user = await User.create({ email, hash: await bcrypt.hash(password, 12) });
  } else {
    user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.hash)))
      return res.status(401).send("Incorrect email or password.");
  }
  res.json({
    email,
    token: jwt.sign({ sub: user.id }, secret, { algorithm: "HS256", expiresIn: "8h", issuer: "daymark", audience: "daymark-client" }),
  });
});
app.use("/api", async (req, res, next) => {
  try {
    const match = (req.headers.authorization || "").match(/^Bearer ([^ ]+)$/);
    if (!match) throw new Error("Missing Bearer token");
    req.owner = jwt.verify(match[1], secret, {
      algorithms: ["HS256"], issuer: "daymark", audience: "daymark-client",
    }).sub;
    if (typeof req.owner !== "string" || !mongoose.isObjectIdOrHexString(req.owner))
      throw new Error("Invalid token subject");
  } catch {
    return res.status(401).send("Please sign in again.");
  }
  if (!(await User.exists({ _id: req.owner })))
    return res.status(401).send("Please sign in again.");
  next();
});
app.param("id", (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).send("Invalid task ID.");
  next();
});
app.get("/api/tasks", async (req, res) =>
  res.json(await Task.find({ owner: req.owner }).sort({ _id: -1 })),
);
const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 3 },
}).single("image");
async function save(req, res) {
  const task = req.params.id
    ? await Task.findOne({ _id: req.params.id, owner: req.owner })
    : new Task({ owner: req.owner });
  if (!task) return res.status(404).send("Task not found.");
  const { title, done, remove } = req.body || {};
  if (Object.keys(req.body || {}).some((k) => !["title", "done", "remove"].includes(k)))
    return res.status(400).send("Unknown task field.");
  if (title !== undefined && typeof title !== "string")
    return res.status(400).send("Title must be a string.");
  if (done !== undefined && ![true, false, "true", "false"].includes(done))
    return res.status(400).send("Done must be true or false.");
  if (remove !== undefined && ![true, false, "true", "false"].includes(remove))
    return res.status(400).send("Remove must be true or false.");
  if (title !== undefined) task.title = title.trim();
  if (!task.title || task.title.length > 120)
    return res.status(400).send("Use 1–120 characters.");
  if (done !== undefined) task.done = String(done) === "true";
  if (remove === "true" || remove === true) task.image = undefined;
  if (req.file) {
    try {
      const img = sharp(req.file.buffer, { limitInputPixels: 25000000 });
      if (!["png", "jpeg", "webp"].includes((await img.metadata()).format))
        throw Error();
      const data = await img
        .rotate()
        .resize(800, 800, { fit: "inside", withoutEnlargement: true })
        .webp()
        .toBuffer();
      task.image = "data:image/webp;base64," + data.toString("base64");
    } catch {
      return res
        .status(400)
        .send("Choose a valid JPEG, PNG or WebP up to 25 megapixels.");
    }
  }
  res.json(await task.save());
}
app.post("/api/tasks", upload, save);
app.patch("/api/tasks/:id", upload, save);
app.delete("/api/tasks/:id", async (req, res) => {
  const task = await Task.findOneAndDelete({
    _id: req.params.id,
    owner: req.owner,
  });
  if (!task) return res.status(404).send("Task not found.");
  res.json({ deleted: true });
});
app.use("/api", (req, res) => res.status(404).send("Unknown endpoint."));
app.use(express.static("dist"));
app.get("/{*path}", (req, res) =>
  res.sendFile("dist/index.html", { root: process.cwd() }),
);
app.use((err, req, res, next) => {
  if (err.code === 11000)
    return res.status(409).send("That email is registered. Try signing in.");
  if (err instanceof multer.MulterError)
    return res.status(400).send("Choose one image up to 5 MB.");
  res
    .status(err.status || (err.name === "CastError" ? 400 : 500))
    .send("Could not process this request.");
});
const server = app.listen(process.env.PORT || 3000, "0.0.0.0", () =>
  console.log(
    "Daymark running at http://localhost:" + (process.env.PORT || 3000),
  ),
);

export { app, server };
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => {
  server.close(async () => { await mongoose.disconnect(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
});
