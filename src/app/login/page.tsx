"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";
import { useAuth } from "@/context/AuthContext";

export default function Login() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>("");
  const [success, setSuccess] = useState<string>("");
  const router = useRouter();
  const { login } = useAuth();

  useEffect(() => {
    if(localStorage){
      localStorage.getItem("token") && router.push("/migration");
    }
  }, []);

  // Google SSO config (same redirect page already exists)
  const CLIENT_ID = "216114294106-ne9o6bmbhqtgjvf6sulg82h1uqem78qa.apps.googleusercontent.com";
  const REDIRECT_URI = "http://localhost:3000/redirect";
  const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
  const SCOPE = "openid email profile https://www.googleapis.com/auth/youtube.readonly";

  function signInWithGoogle() {
    const params = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: SCOPE,
      access_type: "offline",
      prompt: "consent"
    });
    router.push(`${AUTH_ENDPOINT}?${params.toString()}`);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Placeholder: submit to API when backend exists
    const payload = { mode, username, email, password };
    if (mode === "signup") {
      setError("");
      let config = {
        method: "POST",
        url: "/api/signUpUser",
        data: payload
      }
      try {
        const response = await axios(config);
        if (response.status === 201) {
          setMode("login");
          setUsername("");
          setEmail("");
          setPassword("");
          setSuccess("Account created successfully. You can now log in.");
        }
      } catch (err: unknown) {
        if (axios.isAxiosError(err)) {
          const status = err.response?.status;
          if (status === 409) {
            setError("A user with this email already exists.");
            return;
          }
          const apiMessage = (err.response?.data as { error?: string } | undefined)?.error;
          setError(apiMessage || "Something went wrong. Please try again.");
        } else {
          setError("Something went wrong. Please try again.");
        }
      }
    }
    else {
      let config = {
        method: "POST",
        url: "/api/loginUser",
        data: payload
      }
      try {
        const response = await axios(config);
        if (response.status === 200) {
          setSuccess("Logged in successfully.");
          login(response.data.token);
          router.push("/migration");
        }
      } catch (err: unknown) {
        if (axios.isAxiosError(err)) {
          const status = err.response?.status;
          if (status === 401) {
            setError("Invalid credentials.");
            return;
          }
        }
      }
    }
    console.log("Auth submit", payload);
  }

  return (
    <div className="min-h-[60vh] grid place-items-center">
      <div className="w-full max-w-md rounded-lg border border-white/10 bg-zinc-900/60 p-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h1>
          <button
            className="text-sm text-[var(--accent)] hover:underline"
            onClick={() => { setError(""); setMode(mode === "login" ? "signup" : "login") }}
          >
            {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-4 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-300">
            {success}
          </div>
        )}

        <form className="mt-5 grid gap-4" onSubmit={onSubmit}>
          {mode === "signup" &&
            (
              <div className="grid gap-1.5">
                <label className="text-sm text-zinc-300/90" htmlFor="username">Username</label>
                <input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="your_handle"
                  className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                  required
                />
              </div>
            )}

          <div className="grid gap-1.5">
            <label className="text-sm text-zinc-300/90" htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
              required
            />
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm text-zinc-300/90" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
              required
              minLength={6}
            />
          </div>

          <button
            type="submit"
            className="mt-2 rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95"
          >
            {mode === "login" ? "Log In" : "Sign Up"}
          </button>

          <div className="relative my-2 text-center text-xs text-zinc-400">
            <span className="bg-transparent px-2">or</span>
          </div>

          <button
            type="button"
            onClick={signInWithGoogle}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-black/30 px-4 py-2 text-sm hover:border-[var(--accent)]"
          >
            <span>🔐</span>
            Continue with Google
          </button>
        </form>
      </div>
    </div>
  );
}