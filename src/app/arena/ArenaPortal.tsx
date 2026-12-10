"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { createClient, SupabaseClient, User } from "@supabase/supabase-js";

type Section = "home" | "game" | "shop" | "inventory";

const navItems: { key: Section; label: string; href: string }[] = [
  { key: "game", label: "Jeu", href: "/arena/game" },
  { key: "shop", label: "Boutique", href: "/arena/shop" },
  { key: "inventory", label: "Inventaire", href: "/arena/inventory" },
];

function makeArenaClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase n’est pas configuré dans les variables du site.");
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      storageKey: "pokedraft-arena-auth",
    },
  });
}

export default function ArenaPortal({ section }: { section: Section }) {
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [registerMode, setRegisterMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let client: SupabaseClient;
    try {
      client = makeArenaClient();
      setSupabase(client);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Configuration Supabase manquante.");
      setLoading(false);
      return;
    }

    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) setError(sessionError.message);
      const current = data.session?.user;
      setUser(current && !current.is_anonymous ? current : null);
      setLoading(false);
    });

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      const current = session?.user;
      setUser(current && !current.is_anonymous ? current : null);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (registerMode) {
        const cleanName = username.trim();
        if (!/^[A-Za-z0-9_]{3,20}$/.test(cleanName)) {
          throw new Error("Le pseudo doit contenir 3 à 20 lettres, chiffres ou caractères _.");
        }
        if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { username: cleanName },
            emailRedirectTo: `${window.location.origin}/arena`,
          },
        });
        if (signUpError) {
          if (/profiles_username_ci_unique|duplicate key|already registered/i.test(signUpError.message)) {
            throw new Error("Ce pseudo ou cette adresse e-mail est déjà utilisé.");
          }
          throw signUpError;
        }
        if (data.session && data.user) {
          setUser(data.user);
          setMessage("Compte créé. Bienvenue dans l’Arena !");
        } else {
          setMessage("Compte créé. Consulte l’e-mail de confirmation, puis connecte-toi.");
          setRegisterMode(false);
        }
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw new Error("Adresse e-mail ou mot de passe incorrect.");
        setUser(data.user);
        setMessage("Connexion réussie.");
      }
      setPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Une erreur est survenue. Réessaie.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
    if (signOutError) setError(signOutError.message);
    setUser(null);
    setBusy(false);
  }

  if (loading) {
    return <main className="ambient"><div className="shell"><p className="notice">Chargement du compte…</p></div></main>;
  }

  if (!user) {
    return <main className="ambient"><div className="shell">
      <header className="topbar"><Link className="brand" style={{ color: "inherit", textDecoration: "none" }} href="/"><span className="brand-mark">✦</span><span>POKÉ<span className="gradient-text">DRAFT</span></span></Link><span className="pill">ARENA</span></header>
      <section className="hero"><div className="eyebrow">Espace joueur</div><h1>Entre dans<br/><span className="gradient-text">l’Arena.</span></h1><p className="subtitle">Crée un compte pour retrouver ton espace de jeu, ta boutique et ton inventaire.</p></section>
      <form className="panel lobby" onSubmit={submit}>
        <h2 className="section-title">{registerMode ? "Créer un compte" : "Se connecter"}</h2>
        {registerMode && <><label className="field-label" htmlFor="arena-username">Pseudo</label><input className="input" id="arena-username" autoComplete="username" maxLength={20} minLength={3} pattern="[A-Za-z0-9_]{3,20}" required value={username} onChange={event => setUsername(event.target.value)} placeholder="3 à 20 lettres, chiffres ou _"/> <p className="hint">Le pseudo est unique et sera affiché dans l’Arena.</p></>}
        <label className="field-label" htmlFor="arena-email">Adresse e-mail</label><input className="input" id="arena-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="toi@exemple.fr"/>
        <label className="field-label" htmlFor="arena-password">Mot de passe</label><input className="input" id="arena-password" type="password" autoComplete={registerMode ? "new-password" : "current-password"} minLength={registerMode ? 8 : undefined} required value={password} onChange={event => setPassword(event.target.value)} placeholder={registerMode ? "8 caractères minimum" : "Ton mot de passe"}/>
        {error && <p className="notice error">{error}</p>}{message && <p className="notice">{message}</p>}
        <button className="btn primary wide" type="submit" disabled={busy || !supabase}>{busy ? "Patiente…" : registerMode ? "Créer mon compte" : "Se connecter"}</button>
        <button className="btn secondary wide" type="button" disabled={busy} onClick={() => { setRegisterMode(value => !value); setError(""); setMessage(""); }}>{registerMode ? "J’ai déjà un compte" : "Créer un compte"}</button>
        <p className="hint">L’adresse e-mail sert à la connexion et à la récupération du compte.</p>
      </form>
    </div></main>;
  }

  const displayName = user.user_metadata?.username || user.email || "Joueur";
  return <main className="ambient"><div className="shell">
    <header className="topbar"><Link className="brand" style={{ color: "inherit", textDecoration: "none" }} href="/arena"><span className="brand-mark">✦</span><span>POKÉ<span className="gradient-text">DRAFT</span></span></Link><div className="copy-row"><span className="pill">{displayName}</span><button className="btn secondary" type="button" disabled={busy} onClick={() => void signOut()}>Déconnexion</button></div></header>
    <section className="hero"><div className="eyebrow">Espace joueur</div><h1>Bienvenue,<br/><span className="gradient-text">{displayName}.</span></h1><p className="subtitle">Choisis ce que tu veux faire dans PokeDraft.</p></section>
    <nav className="features" aria-label="Menu Arena">{navItems.map(item => <Link key={item.key} className="panel feature" style={{ color: "inherit", textDecoration: "none" }} href={item.href} aria-current={section === item.key ? "page" : undefined}><span className="feature-icon">{item.key === "game" ? "⚔️" : item.key === "shop" ? "🛒" : "🎴"}</span><b>{item.label}</b><span>{item.key === "game" ? "Accéder aux modes de jeu." : item.key === "shop" ? "La boutique sera bientôt disponible." : "Retrouver tes cartes, classées par rareté."}</span></Link>)}</nav>
    {section === "home" && <section className="panel lobby"><h2 className="section-title">Ton espace Arena</h2><p className="hint">Le compte est prêt. Les cartes, la monnaie et les récompenses seront ajoutées avec le mode de jeu.</p></section>}
    {section === "game" && <section className="panel lobby"><h2 className="section-title">Bataille de stats</h2><p className="hint">Le mode de jeu sera ajouté ici. Cette page ne modifie pas les modes actuels du site.</p><Link className="btn secondary wide" href="/arena">Retour à l’Arena</Link></section>}
    {section === "shop" && <section className="panel lobby"><h2 className="section-title">Boutique</h2><p className="hint">La boutique est vide pour le moment. Les objets et achats seront ajoutés plus tard.</p></section>}
    {section === "inventory" && <section className="panel lobby"><h2 className="section-title">Inventaire</h2><p className="hint">Tu n’as pas encore de cartes. Elles seront affichées ici, triées par rareté, quand les récompenses seront disponibles.</p></section>}
    {error && <p className="notice error">{error}</p>}
  </div></main>;
}
