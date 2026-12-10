"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient, User } from "@supabase/supabase-js";

type Section = "home" | "game" | "shop" | "inventory" | "admin";
type ArenaStatus = {
  username: string | null;
  is_whitelisted: boolean;
  is_admin: boolean;
  coins: number;
  gems: number;
};
type ArenaAccount = {
  user_id: string;
  username: string;
  is_whitelisted: boolean;
  is_admin: boolean;
  coins: number;
  gems: number;
};

const restrictedMessage = "Cette partie est encore en développement, l'accès est restreint.";
const numberFormat = new Intl.NumberFormat("fr-FR");
const navItems: { key: Section; label: string; href: string; icon: string; description: string }[] = [
  { key: "game", label: "Jeu", href: "/arena/game", icon: "⚔️", description: "La bataille de stats arrivera ici." },
  { key: "shop", label: "Boutique", href: "/arena/shop", icon: "🛒", description: "La boutique sera ajoutée plus tard." },
  { key: "inventory", label: "Inventaire", href: "/arena/inventory", icon: "🎴", description: "Tes cartes seront classées par rareté ici." },
];

function makeArenaClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase n’est pas configuré dans les variables du site.");
  return createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "pokedraft-arena-auth" },
  });
}

async function getArenaStatus(client: SupabaseClient): Promise<ArenaStatus> {
  const { data, error } = await client.rpc("arena_get_my_status");
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as ArenaStatus | null;
  if (!row) throw new Error("Le profil Arena est introuvable. Vérifie que la migration Supabase a été exécutée.");
  return row;
}

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : "Une erreur est survenue. Réessaie.";
}

export default function ArenaPortal({ section }: { section: Section }) {
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<ArenaStatus | null>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [registerMode, setRegisterMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [adminSearch, setAdminSearch] = useState("");
  const [adminAccounts, setAdminAccounts] = useState<ArenaAccount[]>([]);
  const [grantAmounts, setGrantAmounts] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    let client: SupabaseClient;
    try {
      client = makeArenaClient();
      setSupabase(client);
    } catch (cause) {
      setError(errorText(cause));
      setLoading(false);
      return;
    }

    const { data: listener } = client.auth.onAuthStateChange(event => {
      if (event === "SIGNED_OUT" && active) {
        setUser(null);
        setAccount(null);
      }
    });

    void (async () => {
      try {
        const { data, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        const current = data.session?.user;
        if (current && !current.is_anonymous) {
          const status = await getArenaStatus(client);
          if (active) {
            setUser(current);
            setAccount(status);
          }
        }
      } catch (cause) {
        if (active) setError(errorText(cause));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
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
          const status = await getArenaStatus(supabase);
          setUser(data.user);
          setAccount(status);
          setMessage(status.is_whitelisted ? "Compte créé. Bienvenue dans l’Arena !" : restrictedMessage);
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
        const status = await getArenaStatus(supabase);
        setUser(data.user);
        setAccount(status);
        setMessage(status.is_whitelisted ? "Connexion réussie." : restrictedMessage);
      }
      setPassword("");
    } catch (cause) {
      setError(errorText(cause));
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
    setAccount(null);
    setAdminAccounts([]);
    setBusy(false);
  }

  async function searchAccounts(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!supabase || !account?.is_admin) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: searchError } = await supabase.rpc("arena_admin_search_users", {
        p_search: adminSearch.trim(),
      });
      if (searchError) throw searchError;
      setAdminAccounts((data ?? []) as ArenaAccount[]);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function changeWhitelist(target: ArenaAccount) {
    if (!supabase || !account?.is_admin) return;
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase.rpc("arena_admin_set_whitelist", {
        p_username: target.username,
        p_allowed: !target.is_whitelisted,
      });
      if (updateError) throw updateError;
      await searchAccounts();
      setMessage(target.is_whitelisted ? `Accès retiré pour ${target.username}.` : `${target.username} peut maintenant entrer dans l’Arena.`);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function grantCurrency(target: ArenaAccount, currency: "coins" | "gems") {
    if (!supabase || !account?.is_admin) return;
    const amount = Number(grantAmounts[target.user_id] ?? "");
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError("Entre un nombre entier positif à créditer.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: grantError } = await supabase.rpc("arena_admin_grant_currency", {
        p_username: target.username,
        p_currency: currency,
        p_amount: amount,
      });
      if (grantError) throw grantError;
      await searchAccounts();
      setMessage(`${numberFormat.format(amount)} ${currency === "coins" ? "Coins" : "Gems"} crédités à ${target.username}.`);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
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
        {registerMode && <><label className="field-label" htmlFor="arena-username">Pseudo</label><input className="input" id="arena-username" autoComplete="username" maxLength={20} minLength={3} pattern="[A-Za-z0-9_]{3,20}" required value={username} onChange={event => setUsername(event.target.value)} placeholder="3 à 20 lettres, chiffres ou _"/><p className="hint">Le pseudo est unique et sera affiché dans l’Arena.</p></>}
        <label className="field-label" htmlFor="arena-email">Adresse e-mail</label><input className="input" id="arena-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="toi@exemple.fr"/>
        <label className="field-label" htmlFor="arena-password">Mot de passe</label><input className="input" id="arena-password" type="password" autoComplete={registerMode ? "new-password" : "current-password"} minLength={registerMode ? 8 : undefined} required value={password} onChange={event => setPassword(event.target.value)} placeholder={registerMode ? "8 caractères minimum" : "Ton mot de passe"}/>
        {error && <p className="notice error">{error}</p>}{message && <p className="notice">{message}</p>}
        <button className="btn primary wide" type="submit" disabled={busy || !supabase}>{busy ? "Patiente…" : registerMode ? "Créer mon compte" : "Se connecter"}</button>
        <button className="btn secondary wide" type="button" disabled={busy} onClick={() => { setRegisterMode(value => !value); setError(""); setMessage(""); }}>{registerMode ? "J’ai déjà un compte" : "Créer un compte"}</button>
        <p className="hint">L’adresse e-mail sert à la connexion et à la récupération du compte.</p>
      </form>
    </div></main>;
  }

  if (!account) {
    return <main className="ambient"><div className="shell"><section className="panel lobby"><h1 className="section-title">Compte connecté</h1><p className="notice error">Impossible de vérifier l’accès Arena. Vérifie que la migration Supabase a été exécutée.</p><button className="btn secondary" onClick={() => void signOut()}>Déconnexion</button></section></div></main>;
  }

  if (!account.is_whitelisted) {
    return <main className="ambient"><div className="shell">
      <header className="topbar"><Link className="brand" style={{ color: "inherit", textDecoration: "none" }} href="/"><span className="brand-mark">✦</span><span>POKÉ<span className="gradient-text">DRAFT</span></span></Link><span className="pill">Accès limité</span></header>
      <section className="panel lobby"><div className="eyebrow">Arena</div><h1 className="room-header" style={{ justifyContent: "flex-start" }}>Accès restreint</h1><p className="notice">{restrictedMessage}</p><p className="hint">Ton compte est créé. Un administrateur doit l’ajouter à la whitelist avant que tu puisses accéder à cette partie.</p><button className="btn secondary wide" disabled={busy} onClick={() => void signOut()}>Déconnexion</button></section>
    </div></main>;
  }

  const displayName = account.username || user.user_metadata?.username || user.email || "Joueur";
  return <main className="ambient"><div className="shell">
    <header className="topbar">
      <Link className="brand" style={{ color: "inherit", textDecoration: "none" }} href="/arena"><span className="brand-mark">✦</span><span>POKÉ<span className="gradient-text">DRAFT</span></span></Link>
      <div className="copy-row" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
        <span className="pill" title="Coins"><img src="/arena/coins.svg" alt="" width="18" height="18" style={{ verticalAlign: "middle", marginRight: 5 }}/> {numberFormat.format(account.coins)}</span>
        <span className="pill" title="Gems"><img src="/arena/gems.svg" alt="" width="17" height="18" style={{ verticalAlign: "middle", marginRight: 5 }}/> {numberFormat.format(account.gems)}</span>
        <span className="pill">{displayName}</span>
        <button className="btn secondary" type="button" disabled={busy} onClick={() => void signOut()}>Déconnexion</button>
      </div>
    </header>
    <section className="hero"><div className="eyebrow">Espace joueur</div><h1>Bienvenue,<br/><span className="gradient-text">{displayName}.</span></h1><p className="subtitle">Choisis ce que tu veux faire dans PokeDraft.</p></section>
    <nav className="features" aria-label="Menu Arena">{navItems.map(item => <Link key={item.key} className="panel feature" style={{ color: "inherit", textDecoration: "none" }} href={item.href} aria-current={section === item.key ? "page" : undefined}><span className="feature-icon">{item.icon}</span><b>{item.label}</b><span>{item.description}</span></Link>)}
      {account.is_admin && <Link className="panel feature" style={{ color: "inherit", textDecoration: "none" }} href="/arena/admin" aria-current={section === "admin" ? "page" : undefined}><span className="feature-icon">🛡️</span><b>Administration</b><span>Whitelist et soldes des joueurs.</span></Link>}
    </nav>
    {section === "home" && <section className="panel lobby"><h2 className="section-title">Ton espace Arena</h2><p className="hint">Les cartes, la boutique et la bataille de stats seront ajoutées plus tard.</p></section>}
    {section === "game" && <section className="panel lobby"><h2 className="section-title">Bataille de stats</h2><p className="hint">Le mode de jeu sera ajouté ici. Cette page ne modifie pas les modes actuels du site.</p><Link className="btn secondary wide" href="/arena">Retour à l’Arena</Link></section>}
    {section === "shop" && <section className="panel lobby"><h2 className="section-title">Boutique</h2><p className="hint">La boutique est vide pour le moment. Les objets et achats seront ajoutés plus tard.</p></section>}
    {section === "inventory" && <section className="panel lobby"><h2 className="section-title">Inventaire</h2><p className="hint">Tu n’as pas encore de cartes. Elles seront affichées ici, triées par rareté, quand les récompenses seront disponibles.</p></section>}
    {section === "admin" && (account.is_admin ? <section className="panel lobby">
      <div className="history-head"><div><div className="eyebrow">Espace sécurisé</div><h2 className="section-title">Administration Arena</h2></div><span className="pill">Admin</span></div>
      <p className="hint">Recherche un pseudo pour autoriser l’accès ou créditer des Coins et Gems. Les montants sont ajoutés au solde du compte.</p>
      <form className="bid-controls" onSubmit={event => void searchAccounts(event)}><input className="input" value={adminSearch} onChange={event => setAdminSearch(event.target.value)} placeholder="Pseudo à rechercher"/><button className="btn primary" type="submit" disabled={busy}>Rechercher</button></form>
      {adminAccounts.length > 0 && <div className="collection" style={{ marginTop: 16 }}>{adminAccounts.map(target => <article className="option" key={target.user_id}>
        <div className="history-head"><div><b>{target.username}</b>{target.is_admin && <span className="pill" style={{ marginLeft: 8 }}>Admin</span>}<p className="hint">{target.is_whitelisted ? "Accès autorisé" : "Accès restreint"}</p></div><button className={target.is_whitelisted ? "btn secondary" : "btn primary"} disabled={busy || target.is_admin} onClick={() => void changeWhitelist(target)}>{target.is_admin ? "Administrateur" : target.is_whitelisted ? "Retirer l’accès" : "Ajouter à la whitelist"}</button></div>
        <p className="hint"><img src="/arena/coins.svg" alt="Coins" width="16" height="16" style={{ verticalAlign: "middle" }}/> {numberFormat.format(target.coins)}　<img src="/arena/gems.svg" alt="Gems" width="15" height="16" style={{ verticalAlign: "middle" }}/> {numberFormat.format(target.gems)}</p>
        <label className="field-label" htmlFor={`grant-${target.user_id}`}>Montant à ajouter</label><input className="input" id={`grant-${target.user_id}`} type="number" min="1" step="1" value={grantAmounts[target.user_id] ?? ""} onChange={event => setGrantAmounts(current => ({ ...current, [target.user_id]: event.target.value }))} placeholder="Ex. 100"/>
        <div className="bid-actions"><button className="btn secondary" disabled={busy} onClick={() => void grantCurrency(target, "coins")}>Ajouter des Coins</button><button className="btn secondary" disabled={busy} onClick={() => void grantCurrency(target, "gems")}>Ajouter des Gems</button></div>
      </article>)}</div>}
      {adminAccounts.length === 0 && <p className="hint" style={{ marginTop: 16 }}>Recherche un pseudo pour afficher le compte.</p>}
      {error && <p className="notice error">{error}</p>}{message && <p className="notice">{message}</p>}
    </section> : <section className="panel lobby"><p className="notice error">Cette page est réservée à l’administrateur.</p></section>)}
    {section !== "admin" && error && <p className="notice error">{error}</p>}{section !== "admin" && message && <p className="notice">{message}</p>}
  </div></main>;
}
