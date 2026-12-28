import React, { useState, useEffect, useContext, createContext } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, Link } from "react-router-dom";
import "./style.css";

const Auth = createContext();
function App() {
  const [user, set] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("user"));
      return saved && typeof saved.email === "string" && typeof saved.token === "string" ? saved : null;
    } catch { return null; }
  });
  function login(value) {
    try {
      if (value) sessionStorage.setItem("user", JSON.stringify(value));
      else sessionStorage.removeItem("user");
    } catch { /* Continue with an in-memory session when storage is unavailable. */ }
    set(value);
  }
  async function api(path, method = "GET", body) {
    const headers = {};
    if (user) headers.Authorization = "Bearer " + user.token;
    if (typeof body === "string") headers["Content-Type"] = "application/json";
    const r = await fetch("/api/" + path, { method, headers, body });
    if (user && r.status === 401) login(null);
    if (!r.ok) throw Error(await r.text());
    return r.json();
  }
  return (
    <Auth.Provider value={{ user, login, api }}>
      <header>
        <strong>
          <i>✓</i> Daymark
        </strong>
        {user && <button onClick={() => login(null)}>Sign out</button>}
      </header>
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to="/" /> : <Access />}
        />
        <Route
          path="/register"
          element={user ? <Navigate to="/" /> : <Access key="new" register />}
        />
        <Route
          path="*"
          element={user ? <Dashboard /> : <Navigate to="/login" />}
        />
      </Routes>
    </Auth.Provider>
  );
}
function Access({ register }) {
  const { login, api } = useContext(Auth);
  const [error, message] = useState("");
  const [pending, setPending] = useState(false);
  const label = register ? "Create account" : "Sign in";
  async function submit(e) {
    e.preventDefault();
    setPending(true); message("");
    try {
      login(
        await api(
          register ? "register" : "login",
          "POST",
          JSON.stringify(Object.fromEntries(new FormData(e.target))),
        ),
      );
    } catch (err) {
      message(err.message);
    } finally { setPending(false); }
  }
  return (
    <main className="access">
      <aside>
        <small>YOUR DAILY PLANNER</small>
        <h1>
          Make room for
          <br />
          what matters.
        </h1>
        <div className="sun" />
      </aside>
      <form onSubmit={submit}>
        <h2>{label}</h2>
        <label>
          Email
          <input
            type="email"
            name="email"
            required
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            required
            minLength="8"
            placeholder="At least 8 characters"
          />
        </label>
        <p role="alert">{error}</p>
        <button className="primary" disabled={pending}>{pending ? "Please wait…" : label + " →"}</button>
        <p>
          {register ? "Already registered? " : "New to Daymark? "}
          <Link to={register ? "/login" : "/register"}>
            {register ? "Sign in" : "Create account"}
          </Link>
        </p>
      </form>
    </main>
  );
}
function Dashboard() {
  const { api } = useContext(Auth);
  const [tasks, set] = useState([]),
    [filter, select] = useState("All"),
    [error, message] = useState("");
  const [edit, open] = useState(null),
    [preview, show] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    api("tasks")
      .then(set)
      .catch((e) => message(e.message));
  }, []);
  useEffect(
    () => () => {
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  function editor(task) {
    open(task);
    show(task?.image || "");
    message("");
  }
  async function change(id, method, body) {
    lock(true);
    message("");
    try {
      const saved = await api("tasks" + (id ? "/" + id : ""), method, body);
      set((old) =>
        !id
          ? [saved, ...old]
          : method === "DELETE"
            ? old.filter((t) => t._id !== id)
            : old.map((t) => (t._id === id ? saved : t)),
      );
      if (body instanceof FormData) {
        editor(null);
        select("All");
      }
    } catch (e) {
      message(e.message);
    } finally {
      lock(false);
    }
  }
  const count = tasks.filter((t) => t.done).length;
  const visible = tasks.filter(
    (t) => filter === "All" || t.done === (filter === "Completed"),
  );
  return (
    <main>
      <small>
        {new Date().toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
      </small>
      <section>
        <h1>My tasks</h1>
        <button className="primary" disabled={busy} onClick={() => editor({})}>
          ＋ Add task
        </button>
      </section>
      <progress aria-label="Task completion" max={tasks.length || 1} value={count} /> {count} of{" "}
      {tasks.length} complete
      {edit && (
        <form
          key={edit._id || "new"}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.target);
            if (!preview) data.set("remove", "true");
            change(edit._id, edit._id ? "PATCH" : "POST", data);
          }}
        >
          <label>
            Task name
            <input
              autoFocus
              required
              maxLength="120"
              name="title"
              defaultValue={edit.title}
              placeholder="What needs doing?"
            />
          </label>
          <label>
            Optional image · up to 5 MB
            <input
              type="file"
              name="image"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files[0];
                if (f && (f.size > 5 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(f.type))) {
                  message("Choose a PNG, JPEG or WebP up to 5 MB.");
                  e.target.value = "";
                  return;
                }
                if (f) { message(""); show(URL.createObjectURL(f)); }
                else show(edit.image || "");
              }}
            />
          </label>
          {preview && (
            <>
              <img src={preview} alt="Task preview" />
              <button
                type="button"
                onClick={(e) => {
                  e.target.form.elements.image.value = "";
                  show("");
                }}
              >
                Remove image
              </button>
            </>
          )}
          <section>
            <button type="button" onClick={() => editor(null)}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              Save task
            </button>
          </section>
        </form>
      )}
      <p role="alert">{error}</p>
      <nav>
        {["All", "Active", "Completed"].map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => select(f)}>
            {f}
          </button>
        ))}
      </nav>
      {!visible.length && (
        <article>
          {tasks.length
            ? "No matching tasks."
            : "Your list is clear. Add a task to get started."}
        </article>
      )}
      {visible.map((t) => (
        <article key={t._id}>
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={t.done}
              onChange={() =>
                change(t._id, "PATCH", JSON.stringify({ done: !t.done }))
              }
            />
            <span>{t.title}</span>
          </label>
          <button disabled={busy} onClick={() => editor(t)}>
            Edit
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Delete this task?")) {
                editor(null);
                change(t._id, "DELETE");
              }
            }}
          >
            Delete
          </button>
          {t.image && <img src={t.image} alt={"Attachment for " + t.title} />}
        </article>
      ))}
    </main>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
