"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type DraftStatus = "waiting" | "active" | "finished" | "abandoned";
type StatKey = "strength" | "speed" | "iq" | "defense" | "power" | "endurance" | "technique" | "energy";
type StatOption = { key: StatKey; label: string };
type DraftCard = { id: string; name: string; rarity: string; asset_path: string; stats: Record<StatKey, number> };
type PlacedCard = { stat_key: StatKey; stat_label: string; value: number; card_id: string; card_name: string; asset_path: string };
type DraftPlayer = { user_id: string; username: string; seat: number; filled_count: number; average: number | null; stats: PlacedCard[] };
type DraftSnapshot = {
  game: { id: string; code: string; is_public: boolean; status: DraftStatus; pick_no: number; total_picks: number; current_user_id: string | null; is_host: boolean; player_count: number };
  players: DraftPlayer[];
  current_card: DraftCard | null;
  available_stats: StatOption[];
  my_reward: { winner: boolean; coins: number } | null;
};

const STORAGE_KEY = "pokedraft-arena-stats-draft-game";
const STAT_ORDER: StatOption[] = [
  { key: "strength", label: "Force" }, { key: "speed", label: "Vitesse" },
  { key: "iq", label: "IQ" }, { key: "defense", label: "Défense" },
  { key: "power", label: "Puissance" }, { key: "endurance", label: "Endurance" },
  { key: "technique", label: "Technique" }, { key: "energy", label: "Énergie" },
];

function messageOf(cause: unknown) {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return typeof cause === "string" ? cause : "Une erreur est survenue. Réessaie.";
}

function StatSlots({ player, revealed }: { player: DraftPlayer; revealed: boolean }) {
  const byStat = new Map(player.stats.map(item => [item.stat_key, item]));
  return <div className="collection" style={{ marginTop: 12 }}>
    {STAT_ORDER.map(stat => {
      const placed = byStat.get(stat.key);
      return <article className="owned" key={stat.key} style={{ minHeight: 125, padding: 12 }}>
        <strong>{stat.label}</strong>
        {placed ? <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          {revealed && <img src={placed.asset_path} alt={placed.card_name} loading="lazy" decoding="async" style={{ width: 58, height: 78, objectFit: "contain" }} />}
          <div><p style={{ margin: 0 }}>{placed.card_name}</p><small>{revealed ? `${Number(placed.value)} pts` : "Carte placée · verrouillée"}</small></div>
        </div> : <p className="hint" style={{ marginTop: 12, marginBottom: 0 }}>À remplir</p>}
      </article>;
    })}
  </div>;
}

export default function ArenaStatsBattle({ supabase, userId, onWalletRefresh }: { supabase: SupabaseClient; userId: string; onWalletRefresh: () => Promise<void> | void }) {
  const [gameId, setGameId] = useState("");
  const [snapshot, setSnapshot] = useState<DraftSnapshot | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const walletRefreshed = useRef(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) setGameId(saved);
    else setLoading(false);
  }, []);

  const refresh = useCallback(async (id = gameId) => {
    if (!id) { setLoading(false); return; }
    const { data, error: stateError } = await supabase.rpc("arena_stats_draft_get_state", { p_game: id });
    if (stateError) throw stateError;
    setSnapshot(data as DraftSnapshot);
    setLoading(false);
  }, [gameId, supabase]);

  useEffect(() => {
    if (!gameId) return;
    let active = true;
    const load = async () => {
      try {
        const { data, error: stateError } = await supabase.rpc("arena_stats_draft_get_state", { p_game: gameId });
        if (stateError) throw stateError;
        if (active) {
          setSnapshot(data as DraftSnapshot);
          setError("");
          setLoading(false);
        }
      } catch (cause) {
        if (active) { setError(messageOf(cause)); setLoading(false); }
      }
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 2500);
    return () => { active = false; window.clearInterval(timer); };
  }, [gameId, supabase]);

  useEffect(() => {
    if (snapshot?.game.status !== "finished" || walletRefreshed.current) return;
    walletRefreshed.current = true;
    void Promise.resolve(onWalletRefresh()).catch(() => undefined);
  }, [snapshot?.game.status, onWalletRefresh]);

  async function perform(action: () => Promise<unknown>, success?: string) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await action();
      if (success) setMessage(success);
      await refresh();
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  async function enterGame(rpc: string, args: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true); setError(""); setMessage(""); setSnapshot(null); setLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc(rpc, args);
      if (rpcError) throw rpcError;
      const id = (data as { id?: string } | null)?.id;
      if (!id) throw new Error("Le serveur n’a pas renvoyé l’identifiant du salon.");
      window.localStorage.setItem(STORAGE_KEY, id);
      setGameId(id);
      walletRefreshed.current = false;
      setMessage("Salon rejoint. Chaque joueur utilisera uniquement ses propres cartes uniques.");
    } catch (cause) { setError(messageOf(cause)); setLoading(false); }
    finally { setBusy(false); }
  }

  async function leaveGame() {
    if (!gameId || busy) return;
    setBusy(true); setError("");
    try {
      if (snapshot?.game.status === "waiting") {
        const { error: leaveError } = await supabase.rpc("arena_stats_draft_leave_waiting_game", { p_game: gameId });
        if (leaveError) throw leaveError;
      }
      window.localStorage.removeItem(STORAGE_KEY);
      setGameId(""); setSnapshot(null); setMessage(""); setError(""); setLoading(false);
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  }

  async function joinByCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await enterGame("arena_stats_draft_join_game", { p_code: code.trim().toUpperCase() });
  }

  if (loading && !snapshot) return <section className="panel lobby"><p className="hint">Chargement du salon…</p></section>;

  if (!gameId || !snapshot) return <section className="panel lobby">
    <h2 className="section-title">Bataille de stats</h2>
    <p className="hint">Chaque joueur tire à son tour une carte unique de sa propre collection et la place dans une statistique libre. Une statistique remplie ne peut plus être changée. La meilleure moyenne après 8 tours par joueur gagne.</p>
    <p className="hint">Il faut au moins 8 cartes uniques. De 2 à 8 joueurs.</p>
    <div className="bid-actions" style={{ marginTop: 16 }}>
      <button className="btn primary" disabled={busy} onClick={() => void enterGame("arena_stats_draft_create_game", { p_public: false })}>Créer un salon privé</button>
      <button className="btn secondary" disabled={busy} onClick={() => void enterGame("arena_stats_draft_join_queue")}>Rejoindre une partie publique</button>
    </div>
    <form onSubmit={joinByCode} style={{ marginTop: 18 }}>
      <label className="field-label" htmlFor="stats-draft-code">Rejoindre avec un code</label>
      <div className="bid-controls"><input className="input" id="stats-draft-code" value={code} onChange={event => setCode(event.target.value.toUpperCase())} maxLength={6} required /><button className="btn secondary" disabled={busy || code.trim().length < 6}>Rejoindre</button></div>
    </form>
    {error && <p className="error" role="alert">{error}</p>}{message && <p className="hint" role="status">{message}</p>}
  </section>;

  const game = snapshot.game;
  const currentPlayer = snapshot.players.find(player => player.user_id === game.current_user_id);
  const isMyTurn = game.status === "active" && game.current_user_id === userId;
  const isWaiting = game.status === "waiting";
  const allFinished = game.status === "finished";
  const percentage = game.total_picks > 0 ? Math.round((game.pick_no / game.total_picks) * 100) : 0;

  return <main className="panel lobby" style={{ marginTop: 12 }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
      <div><p className="eyebrow" style={{ marginBottom: 6 }}>BATAILLE DE STATS · PLACEMENT</p><h2 className="section-title" style={{ margin: 0 }}>{isWaiting ? "Salle d’attente" : allFinished ? "Résultats" : "Partie en cours"}</h2></div>
      <span className="pill">{game.player_count}/8 joueurs</span>
    </header>
    <section className="panel history" style={{ marginTop: 16 }}>
      <strong>Code : {game.code}</strong><p className="hint" style={{ margin: "6px 0 12px" }}>{isWaiting ? "Partage ce code. La partie démarre quand l’hôte le décide." : `Tour ${game.pick_no}/${game.total_picks} · ${snapshot.players.length} joueur${snapshot.players.length > 1 ? "s" : ""}`}</p>
      <div className="bid-actions"><button className="btn secondary" onClick={() => void navigator.clipboard?.writeText(game.code).then(() => setMessage("Code copié."))}>Copier le code</button>{(isWaiting || allFinished) && <button className="btn secondary" disabled={busy} onClick={() => void leaveGame()}>{isWaiting ? "Quitter le salon" : "Retour au jeu"}</button>}</div>
    </section>

    {isWaiting ? <div className="arena-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16, marginTop: 16 }}>
      <section className="panel"><h3>Joueurs et scores</h3>{snapshot.players.map((player, index) => <p key={player.user_id}>{index + 1}. <strong>{player.username}</strong>{player.user_id === userId ? " (toi)" : ""} · {player.filled_count}/8 statistiques</p>)}<p className="hint">Il faut au moins deux joueurs et huit cartes uniques par joueur.</p>{game.is_host && <button className="btn primary wide" disabled={busy || game.player_count < 2} onClick={() => void perform(async () => { const { error: startError } = await supabase.rpc("arena_stats_draft_start_game", { p_game: game.id }); if (startError) throw startError; }, "La partie commence !")}>Démarrer la partie</button>}</section>
      <section className="panel"><h3>En attente</h3><p className="hint">Les joueurs présents : {snapshot.players.map(p => p.username).join(", ") || "personne"}.</p></section>
    </div> : null}

    {game.status === "active" && <>
      <div style={{ marginTop: 18 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><strong>Progression</strong><span>{percentage}%</span></div><div style={{ height: 8, background: "#263149", borderRadius: 99, marginTop: 8 }}><div style={{ height: "100%", width: `${percentage}%`, background: "linear-gradient(90deg,#ffcc70,#ff8296)", borderRadius: 99 }} /></div></div>
      <section className="panel" style={{ marginTop: 16, textAlign: "center" }}>
        <h3>{isMyTurn ? "C’est ton tour : place cette carte" : `Au tour de ${currentPlayer?.username ?? "un joueur"}`}</h3>
        {snapshot.current_card && <div style={{ margin: "12px auto", maxWidth: 290 }}>
          {!failedImages[snapshot.current_card.id] ? <img src={snapshot.current_card.asset_path} alt={snapshot.current_card.name} onError={() => setFailedImages(current => ({ ...current, [snapshot.current_card!.id]: true }))} decoding="async" style={{ width: "100%", maxHeight: 430, objectFit: "contain", borderRadius: 12 }} /> : <div className="panel" style={{ minHeight: 220, display: "grid", placeItems: "center" }}><strong>{snapshot.current_card.name}</strong><small>Image indisponible : vérifie que le SVG existe dans public/arena/cards.</small></div>}
          <h3>{snapshot.current_card.name}</h3><small>{snapshot.current_card.rarity}</small>
        </div>}
        {isMyTurn ? <><p className="hint">Choisis une statistique encore vide. Elle sera verrouillée après le placement.</p><div className="bid-actions" style={{ justifyContent: "center" }}>{snapshot.available_stats.map(stat => <button key={stat.key} className="btn secondary" disabled={busy} onClick={() => void perform(async () => { const { error: chooseError } = await supabase.rpc("arena_stats_draft_choose_stat", { p_game: game.id, p_stat_key: stat.key }); if (chooseError) throw chooseError; }, `${snapshot.current_card?.name} placé dans ${stat.label}.`)}>{stat.label}: {snapshot.current_card?.stats?.[stat.key] ?? "—"}</button>)}</div></> : <p className="hint">Tu ne peux pas placer cette carte. Chaque joueur tire uniquement dans sa propre collection.</p>}
      </section>
      <div className="arena-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16, marginTop: 16 }}>{snapshot.players.map(player => <section className="panel" key={player.user_id}><header style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><strong>{player.username}{player.user_id === userId ? " (toi)" : ""}</strong><span className="pill">{player.filled_count}/8</span></header><StatSlots player={player} revealed={allFinished} />{allFinished && <p><strong>Moyenne : {Number(player.average ?? 0).toFixed(2)}</strong></p>}</section>)}</div>
    </>}

    {allFinished && <>
      <section className="panel history" style={{ marginTop: 16 }}><h3>Partie terminée</h3><p>{snapshot.players.filter(player => player.average === Math.max(...snapshot.players.map(item => Number(item.average ?? 0)))).map(player => player.username).join(" et ")} remporte{snapshot.players.filter(player => player.average === Math.max(...snapshot.players.map(item => Number(item.average ?? 0)))).length > 1 ? "nt" : ""} la partie avec la meilleure moyenne.</p>{snapshot.my_reward && <p className="hint">{snapshot.my_reward.winner ? "Victoire !" : "Partie terminée."} Récompense : {snapshot.my_reward.coins} Coins.</p>}</section>
      <div className="arena-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16, marginTop: 16 }}>{snapshot.players.map(player => <section className="panel" key={player.user_id}><header style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><strong>{player.username}{player.user_id === userId ? " (toi)" : ""}</strong><span className="pill">Moyenne {Number(player.average ?? 0).toFixed(2)}</span></header><StatSlots player={player} revealed /></section>)}</div>
    </>}

    {error && <p className="error" role="alert" style={{ marginTop: 14 }}>{error}</p>}{message && <p className="hint" role="status" style={{ marginTop: 14 }}>{message}</p>}
  </main>;
}
