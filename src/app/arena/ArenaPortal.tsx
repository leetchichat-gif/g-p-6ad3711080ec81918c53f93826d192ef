"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import ArenaStatsBattle from "./ArenaStatsBattle";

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
type ArenaRarity = "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic" | "secret" | "divine";
type ArenaCard = { id: string; name: string; rarity: ArenaRarity; rarity_order: number; asset_path: string; quantity: number };
type BoosterPull = ArenaCard & { draw_no: number; result: "new" | "duplicate_kept" | "duplicate_discarded" };
type ArenaInventory = { unique_cards: ArenaCard[]; duplicate_cards: ArenaCard[] };
type ShopState = { coins: number; gems: number; last_daily_claim_at: string | null; can_claim_daily: boolean; booster_price_coins: number; booster_price_gems: number; maximum_quantity: number; gem_odds: Record<string, number> };
type BoosterOpenResponse = { pulls: BoosterPull[]; coins: number; gems: number; payment_currency: "coins" | "gems"; amount_spent: number; coins_spent: number; gems_spent: number; quantity: number };

const restrictedMessage = "Cette partie est encore en développement, l'accès est restreint.";
const numberFormat = new Intl.NumberFormat("fr-FR");
const rarityInfo: Record<ArenaRarity, { label: string; color: string }> = {
  common: { label: "Commun", color: "#c5a27f" }, uncommon: { label: "Peu commun", color: "#8ad0a5" },
  rare: { label: "Rare", color: "#75baff" }, epic: { label: "Épique", color: "#c39aff" },
  legendary: { label: "Légendaire", color: "#ffc65c" }, mythic: { label: "Mythique", color: "#ff75dc" },
  secret: { label: "Secrète", color: "#74e3e1" }, divine: { label: "Divin", color: "#fff0ae" },
};
const specialReveal: Partial<Record<ArenaRarity, string>> = {
  mythic: "/arena/cards/reveal-mythique.svg", secret: "/arena/cards/reveal-secrete.svg", divine: "/arena/cards/reveal-divine.svg",
};
const sortedRarities = Object.keys(rarityInfo) as ArenaRarity[];
const navItems: { key: Section; label: string; href: string; icon: string; description: string }[] = [
  { key: "game", label: "Jeu", href: "/arena/game", icon: "⚔️", description: "Bataille de stats, de 2 à 8 joueurs." },
  { key: "shop", label: "Boutique", href: "/arena/shop", icon: "🛒", description: "Boosters et Coins quotidiens." },
  { key: "inventory", label: "Inventaire", href: "/arena/inventory", icon: "🎴", description: "Collection unique et doublons." },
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
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return typeof cause === "string" ? cause : "Une erreur est survenue. Réessaie.";
}

function formatRemaining(lastClaimAt: string, now: number) {
  const remaining = Math.max(0, new Date(lastClaimAt).getTime() + 24 * 60 * 60 * 1000 - now);
  if (remaining === 0) return "maintenant";
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.ceil((remaining % 3_600_000) / 60_000);
  return `${hours} h ${minutes} min`;
}

function InventoryCards({ cards, empty, duplicates }: { cards: ArenaCard[]; empty: string; duplicates: boolean }) {
  if (cards.length === 0) return <p className="hint">{empty}</p>;
  return <div>{sortedRarities.map(rarity => {
    const rarityCards = cards.filter(card => card.rarity === rarity);
    if (rarityCards.length === 0) return null;
    return <section key={rarity} style={{ marginTop: 16 }}>
      <h4 className="section-title" style={{ color: rarityInfo[rarity].color }}>{rarityInfo[rarity].label}</h4>
      <div className="collection">{rarityCards.map(card => <article className="owned" key={card.id} style={{ position: "relative" }}>
        {duplicates && <span className="pill" style={{ position: "absolute", top: 8, right: 8, zIndex: 1 }}>×{card.quantity}</span>}
        <img src={card.asset_path} alt={card.name} loading="lazy" decoding="async" style={{ width: "100%", height: 245, objectFit: "contain" }}/>
        <p>{card.name}</p>
        {duplicates && <small>{card.quantity} doublon{card.quantity > 1 ? "s" : ""}</small>}
      </article>)}</div>
    </section>;
  })}</div>;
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
  const [shopState, setShopState] = useState<ShopState | null>(null);
  const [inventory, setInventory] = useState<ArenaInventory | null>(null);
  const [boosterQuantity, setBoosterQuantity] = useState(1);
  const [boosterCurrency, setBoosterCurrency] = useState<"coins" | "gems">("coins");
  const [pulls, setPulls] = useState<BoosterPull[]>([]);
  const [pullIndex, setPullIndex] = useState(0);
  const [revealStage, setRevealStage] = useState<"idle" | "opening" | "special" | "card" | "complete">("idle");
  const [shopNow, setShopNow] = useState(Date.now());

  useEffect(() => {
    if (section !== "admin" || !user || !account?.is_admin || !account.username) return;
    const self: ArenaAccount = { user_id: user.id, username: account.username, is_whitelisted: account.is_whitelisted, is_admin: account.is_admin, coins: account.coins, gems: account.gems };
    setAdminAccounts(current => current.some(item => item.user_id === self.user_id)
      ? current.map(item => item.user_id === self.user_id ? self : item)
      : [self, ...current]);
  }, [section, user?.id, account?.username, account?.is_admin, account?.is_whitelisted, account?.coins, account?.gems]);

  useEffect(() => {
    if (!supabase || !user || !account?.is_whitelisted) return;
    let active = true;
    const loadSectionData = async () => {
      try {
        if (section === "shop") {
          const { data, error: stateError } = await supabase.rpc("arena_get_shop_state");
          if (stateError) throw stateError;
          if (active) setShopState(data as ShopState);
        }
        if (section === "inventory") {
          const { data, error: stateError } = await supabase.rpc("arena_get_inventory");
          if (stateError) throw stateError;
          if (active) setInventory(data as ArenaInventory);
        }
      } catch (cause: unknown) {
        if (active) setError(errorText(cause));
      }
    };
    void loadSectionData();
    return () => { active = false; };
  }, [supabase, user?.id, account?.is_whitelisted, section]);

  useEffect(() => {
    if (section !== "shop") return;
    const timer = window.setInterval(() => setShopNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [section]);

  useEffect(() => {
    const pull = pulls[pullIndex];
    if (!pull || (revealStage !== "opening" && revealStage !== "special")) return;
    const delay = revealStage === "opening" ? 1800 : 2400;
    const nextStage = revealStage === "opening" && specialReveal[pull.rarity] ? "special" : "card";
    const timer = window.setTimeout(() => setRevealStage(nextStage), delay);
    return () => window.clearTimeout(timer);
  }, [pulls, pullIndex, revealStage]);

  async function refreshAccount() {
    if (!supabase) return;
    const status = await getArenaStatus(supabase);
    setAccount(status);
  }

  async function claimDailyCoins() {
    if (!supabase) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { error: claimError } = await supabase.rpc("arena_claim_daily_coins");
      if (claimError) throw claimError;
      await refreshAccount();
      const { data, error: stateError } = await supabase.rpc("arena_get_shop_state");
      if (stateError) throw stateError;
      setShopState(data as ShopState);
      setMessage("1 000 Coins quotidiens ajoutés à ton portefeuille.");
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  async function openBoosters() {
    if (!supabase || busy) return;
    const quantity = Math.min(100, Math.max(1, Math.trunc(boosterQuantity)));
    setBusy(true); setError(""); setMessage(""); setPulls([]); setPullIndex(0); setRevealStage("idle");
    try {
      const { data, error: openError } = await supabase.rpc("arena_open_boosters", {
        p_quantity: quantity,
        p_request_id: crypto.randomUUID(),
        p_currency: boosterCurrency,
      });
      if (openError) throw openError;
      const result = data as BoosterOpenResponse;
      if (!result || !Array.isArray(result.pulls) || result.pulls.length !== quantity) throw new Error("La réponse du serveur ne contient pas toutes les cartes du booster.");
      setPulls(result.pulls);
      setBoosterQuantity(quantity);
      setRevealStage("opening");
      try { await refreshAccount(); } catch (cause) { setError(`Cartes enregistrées. Actualisation du solde impossible : ${errorText(cause)}`); }
      try {
        const { data: nextShopState, error: stateError } = await supabase.rpc("arena_get_shop_state");
        if (stateError) throw stateError;
        setShopState(nextShopState as ShopState);
      } catch (cause) { setError(`Cartes enregistrées. Actualisation de la boutique impossible : ${errorText(cause)}`); }
    } catch (cause) { setRevealStage("idle"); setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  async function refreshInventory() {
    if (!supabase) return;
    const { data, error: inventoryError } = await supabase.rpc("arena_get_inventory");
    if (inventoryError) throw inventoryError;
    setInventory(data as ArenaInventory);
  }

  function showNextCard() {
    if (pullIndex + 1 >= pulls.length) { setRevealStage("complete"); return; }
    setPullIndex(index => index + 1);
    setRevealStage("opening");
  }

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
      const results = (data ?? []) as ArenaAccount[];
      if (user && account.username && account.username.toLowerCase().includes(adminSearch.trim().toLowerCase()) && !results.some(item => item.user_id === user.id)) {
        results.unshift({ user_id: user.id, username: account.username, is_whitelisted: account.is_whitelisted, is_admin: account.is_admin, coins: account.coins, gems: account.gems });
      }
      setAdminAccounts(results);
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
      setAdminAccounts(current => current.map(item => item.user_id === target.user_id ? { ...item, is_whitelisted: !target.is_whitelisted } : item));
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
      const { data, error: grantError } = await supabase.rpc("arena_admin_grant_currency", {
        p_username: target.username,
        p_currency: currency,
        p_amount: amount,
      });
      if (grantError) throw grantError;
      const balances = (Array.isArray(data) ? data[0] : data) as { coins?: number | string; gems?: number | string } | null;
      if (!balances) throw new Error("Le serveur n’a pas renvoyé le nouveau solde.");
      const coins = Number(balances.coins ?? target.coins);
      const gems = Number(balances.gems ?? target.gems);
      setAdminAccounts(current => current.map(item => item.user_id === target.user_id ? { ...item, coins, gems } : item));
      if (target.user_id === user?.id) setAccount(current => current ? { ...current, coins, gems } : current);
      setGrantAmounts(current => ({ ...current, [target.user_id]: "" }));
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
    {section === "home" && <section className="panel lobby"><h2 className="section-title">Ton espace Arena</h2><p className="hint">Ouvre des boosters dans la boutique et retrouve tes cartes dans l’inventaire. La bataille de stats arrivera plus tard.</p></section>}
    {section === "game" && (supabase ? <ArenaStatsBattle supabase={supabase} userId={user.id} onWalletRefresh={refreshAccount}/> : <section className="panel lobby"><p className="notice">Connexion à l’Arena en cours…</p></section>)}
    {section === "shop" && <>
      <section className="panel lobby">
        <div className="history-head"><div><div className="eyebrow">Boutique Arena</div><h2 className="section-title">Booster de cartes</h2></div><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><span className="pill"><img src="/arena/coins.svg" alt="" width="18" height="18" style={{ verticalAlign: "middle", marginRight: 5 }}/> {numberFormat.format(account.coins)} Coins</span><span className="pill"><img src="/arena/gems.svg" alt="" width="18" height="18" style={{ verticalAlign: "middle", marginRight: 5 }}/> {numberFormat.format(account.gems)} Gems</span></div></div>
        <p className="hint">Chaque booster contient une carte. Choisis le paiement et combien en ouvrir, de 1 à 100. Les cartes seront révélées une par une, des Communes aux Divines.</p>
        <div className="option" style={{ marginTop: 16 }}>
          <label className="field-label" htmlFor="booster-quantity">Nombre de boosters</label>
          <div className="bid-controls"><input className="input" id="booster-quantity" type="number" min="1" max="100" step="1" value={boosterQuantity} disabled={busy || revealStage !== "idle" && revealStage !== "complete"} onChange={event => setBoosterQuantity(Math.min(100, Math.max(1, Math.trunc(Number(event.target.value) || 1))))}/><span className="pill">Quantité : {boosterQuantity}</span></div>
          <div className="bid-actions" style={{ marginTop: 12 }}>
            <button type="button" className={`btn ${boosterCurrency === "coins" ? "primary" : "secondary"}`} disabled={busy || revealStage !== "idle" && revealStage !== "complete"} onClick={() => setBoosterCurrency("coins")}><img src="/arena/coins.svg" alt="" width="18" height="18" style={{ verticalAlign: "middle", marginRight: 6 }}/> Payer en Coins</button>
            <button type="button" className={`btn ${boosterCurrency === "gems" ? "primary" : "secondary"}`} disabled={busy || revealStage !== "idle" && revealStage !== "complete"} onClick={() => setBoosterCurrency("gems")}><img src="/arena/gems.svg" alt="" width="18" height="18" style={{ verticalAlign: "middle", marginRight: 6 }}/> Payer en Gems</button>
          </div>
          <button className="btn primary wide" style={{ marginTop: 12 }} disabled={busy || !shopState || boosterQuantity < 1 || boosterQuantity > 100 || (boosterCurrency === "coins" ? account.coins : account.gems) < boosterQuantity * 100 || (revealStage !== "idle" && revealStage !== "complete")} onClick={() => void openBoosters()}>{busy ? "Ouverture en cours…" : `Ouvrir ${boosterQuantity} booster${boosterQuantity > 1 ? "s" : ""} · ${numberFormat.format(boosterQuantity * 100)} ${boosterCurrency === "coins" ? "Coins" : "Gems"}`}</button>
          {(boosterCurrency === "coins" ? account.coins : account.gems) < boosterQuantity * 100 && <p className="hint">Il te manque {numberFormat.format(boosterQuantity * 100 - (boosterCurrency === "coins" ? account.coins : account.gems))} {boosterCurrency === "coins" ? "Coins" : "Gems"}.{boosterCurrency === "coins" ? " Récupère tes Coins quotidiens ci-dessous." : ""}</p>}
          <div className="notice" style={{ marginTop: 14 }}><b>Probabilités avec les Gems</b><p>Épique 60 % · Légendaire 26 % · Mythique 10 % · Secrète 3 % · Divin 1 %.</p><p className="hint">Les cartes Communes, Peu communes et Rares ont 0 % de chance de sortir avec un booster payé en Gems.</p></div>
        </div>
        <div className="notice" style={{ marginTop: 16 }}><b>Récompense quotidienne : 1 000 Coins</b><p>Tu peux la récupérer une fois toutes les 24 heures.</p><button className="btn secondary" disabled={busy || !shopState?.can_claim_daily} onClick={() => void claimDailyCoins()}>{shopState?.can_claim_daily ? "Récupérer 1 000 Coins" : `Déjà récupérés${shopState?.last_daily_claim_at ? ` · à nouveau dans ${formatRemaining(shopState.last_daily_claim_at, shopNow)}` : ""}`}</button></div>
        {revealStage === "opening" && pulls[pullIndex] && <div className="panel pokemon-card" style={{ marginTop: 18, textAlign: "center" }}><p className="eyebrow">Booster {pullIndex + 1}/{pulls.length} · ouverture</p><img src="/arena/cards/booster-opening-animation.svg" alt="Animation d’ouverture du booster" style={{ display: "block", width: "min(100%, 430px)", height: 300, objectFit: "contain", margin: "0 auto" }}/><p className="hint">Le booster s’ouvre…</p></div>}
        {revealStage === "special" && pulls[pullIndex] && <div className="panel pokemon-card" style={{ marginTop: 18, textAlign: "center" }}><p className="eyebrow">Une carte {rarityInfo[pulls[pullIndex].rarity].label} !</p><img src={specialReveal[pulls[pullIndex].rarity]} alt={`Animation de révélation ${rarityInfo[pulls[pullIndex].rarity].label}`} style={{ display: "block", width: "min(100%, 520px)", height: 300, objectFit: "contain", margin: "0 auto" }}/></div>}
        {revealStage === "card" && pulls[pullIndex] && <div className="panel pokemon-card" style={{ marginTop: 18, textAlign: "center" }}><div className="history-head"><span className="pill">Carte {pullIndex + 1}/{pulls.length}</span><span className="pill" style={{ color: rarityInfo[pulls[pullIndex].rarity].color }}>{rarityInfo[pulls[pullIndex].rarity].label}</span></div><img src={pulls[pullIndex].asset_path} alt={pulls[pullIndex].name} decoding="async" style={{ display: "block", width: "min(100%, 360px)", height: "auto", maxHeight: 540, objectFit: "contain", margin: "14px auto" }}/><h3 className="section-title">{pulls[pullIndex].name}</h3><p className="hint">{pulls[pullIndex].result === "new" ? "Nouvelle carte ajoutée à tes cartes uniques." : pulls[pullIndex].result === "duplicate_kept" ? "Doublon conservé dans ton inventaire." : "Doublon Commun à Épique : il a été automatiquement supprimé."}</p><button className="btn primary wide" onClick={showNextCard}>{pullIndex + 1 < pulls.length ? "Carte suivante" : "Terminer l’ouverture"} <span aria-hidden="true">→</span></button></div>}
        {revealStage === "complete" && <div className="notice" style={{ marginTop: 18 }}><b>Ouverture terminée : {pulls.length} carte{pulls.length > 1 ? "s" : ""} révélée{pulls.length > 1 ? "s" : ""}.</b><p>Les cartes sont déjà enregistrées dans ton inventaire et affichées dans l’ordre des raretés.</p><button className="btn secondary" onClick={() => { setPulls([]); setRevealStage("idle"); }}>Retour à la boutique</button></div>}
      </section>
    </>}
    {section === "inventory" && <section className="panel lobby"><div className="history-head"><div><div className="eyebrow">Collection Arena</div><h2 className="section-title">Inventaire</h2></div><button className="btn secondary" disabled={busy} onClick={() => { setBusy(true); void refreshInventory().catch(cause => setError(errorText(cause))).finally(() => setBusy(false)); }}>Actualiser</button></div>
      {!inventory ? <p className="notice">Chargement de l’inventaire…</p> : <>
        <h3 className="section-title" style={{ marginTop: 18 }}>Cartes uniques · {inventory.unique_cards.length}</h3>
        <InventoryCards cards={inventory.unique_cards} empty="Aucune carte unique pour le moment. Ouvre un booster dans la boutique !" duplicates={false}/>
        <h3 className="section-title" style={{ marginTop: 28 }}>Doublons · {inventory.duplicate_cards.reduce((sum, card) => sum + card.quantity, 0)}</h3>
        <p className="hint">Les doublons Légendaires, Mythiques, Secrets et Divins sont conservés. Les doublons Commun à Épique sont supprimés automatiquement.</p>
        <InventoryCards cards={inventory.duplicate_cards} empty="Aucun doublon conservé pour le moment." duplicates/>
      </>}
    </section>}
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
