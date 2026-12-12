"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FormEvent } from "react";

type Player = { user_id: string; username: string; seat: number; score: number; answered: boolean };
type QuestionCard = { id: string; name: string; rarity: string; portrait_path: string; value: number | null };
type Snapshot = {
  game: { id: string; code: string; is_public: boolean; status: "waiting" | "active" | "finished" | "abandoned"; round_no: number; round_total: number; is_host: boolean; answered_count: number; player_count: number; can_advance: boolean };
  players: Player[];
  question: null | { stat_key: string; stat_label: string; left_card: QuestionCard; right_card: QuestionCard; has_answered: boolean; is_correct: boolean | null; correct_card_id: string | null };
  my_reward: null | { winner: boolean; coins: number };
};

const STORAGE_KEY = "pokedraft-arena-stats-game";
const rarityNames: Record<string, string> = { common: "Commun", uncommon: "Peu commun", rare: "Rare", epic: "Épique", legendary: "Légendaire", mythic: "Mythique", secret: "Secret", divine: "Divin" };
const numberFormat = new Intl.NumberFormat("fr-FR");

function errorText(cause: unknown) {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return typeof cause === "string" ? cause : "Une erreur est survenue. Réessaie.";
}

export default function ArenaStatsBattle({ supabase, userId, onWalletRefresh }: { supabase: SupabaseClient; userId: string; onWalletRefresh: () => Promise<void> }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [gameId, setGameId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refreshedReward = useRef("");

  const refreshGame = useCallback(async (id: string, quiet = false) => {
    try {
      const { data, error: stateError } = await supabase.rpc("arena_stats_get_state", { p_game: id });
      if (stateError) throw stateError;
      const next = data as Snapshot;
      if (!next?.game) throw new Error("État de partie invalide.");
      setSnapshot(next);
      setGameId(id);
      if (next.game.status === "finished" && refreshedReward.current !== id) {
        refreshedReward.current = id;
        await onWalletRefresh();
      }
      if (!quiet) setError("");
    } catch (cause) {
      if (!quiet) setError(errorText(cause));
    }
  }, [supabase, onWalletRefresh]);

  useEffect(() => {
    const savedId = window.localStorage.getItem(STORAGE_KEY);
    if (savedId) { setGameId(savedId); void refreshGame(savedId, true); }
    const timer = window.setInterval(() => {
      const currentId = window.localStorage.getItem(STORAGE_KEY);
      if (currentId) void refreshGame(currentId, true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [refreshGame]);

  async function runAction(action: () => Promise<string | void>, success?: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const id = await action();
      if (id) { window.localStorage.setItem(STORAGE_KEY, id); setGameId(id); await refreshGame(id); }
      else if (gameId) await refreshGame(gameId);
      if (success) setNotice(success);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  async function createGame(isPublic: boolean) {
    await runAction(async () => {
      const { data, error: rpcError } = await supabase.rpc("arena_stats_create_game", { p_public: isPublic });
      if (rpcError) throw rpcError;
      const result = data as { id: string; code: string };
      if (!result?.id) throw new Error("Le serveur n’a pas créé le salon.");
      setJoinCode(result.code);
      return result.id;
    }, isPublic ? "Tu es dans la file publique. Partage le code pour inviter jusqu’à 7 joueurs." : "Salon privé créé. Partage le code avec les autres joueurs.");
  }

  async function joinExistingGame(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction(async () => {
      const { data, error: rpcError } = await supabase.rpc("arena_stats_join_game", { p_code: joinCode.trim().toUpperCase() });
      if (rpcError) throw rpcError;
      return (data as { id: string }).id;
    }, "Tu as rejoint le salon.");
  }

  async function joinQueue() {
    await runAction(async () => {
      const { data, error: rpcError } = await supabase.rpc("arena_stats_join_queue");
      if (rpcError) throw rpcError;
      const result = data as { id: string; code: string };
      setJoinCode(result.code);
      return result.id;
    }, "Tu as rejoint la file publique.");
  }

  async function startGame() {
    await runAction(async () => {
      const { error: rpcError } = await supabase.rpc("arena_stats_start_game", { p_game: gameId });
      if (rpcError) throw rpcError;
    }, "La bataille commence !");
  }

  async function submitAnswer(cardId: string) {
    await runAction(async () => {
      const { error: rpcError } = await supabase.rpc("arena_stats_submit_answer", { p_game: gameId, p_card_id: cardId });
      if (rpcError) throw rpcError;
    });
  }

  async function advanceRound() {
    await runAction(async () => {
      const { error: rpcError } = await supabase.rpc("arena_stats_advance_round", { p_game: gameId });
      if (rpcError) throw rpcError;
    });
  }

  async function leaveWaitingGame() {
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: rpcError } = await supabase.rpc("arena_stats_leave_waiting_game", { p_game: gameId });
      if (rpcError) throw rpcError;
      window.localStorage.removeItem(STORAGE_KEY);
      setSnapshot(null); setGameId(""); setJoinCode("");
      setNotice("Tu as quitté le salon.");
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  async function copyCode() {
    if (!snapshot) return;
    try { await navigator.clipboard.writeText(snapshot.game.code); setNotice("Code copié."); }
    catch { setError("Le presse-papiers n’est pas accessible sur cet appareil."); }
  }

  if (!snapshot) return <section className="panel lobby">
    <div className="eyebrow">Arena · multijoueur</div><h2 className="section-title">Bataille de stats</h2>
    <p className="hint">De 2 à 8 joueurs, 10 manches, sans timer. Chaque joueur compare deux cartes de sa collection unique ; les doublons ne sont jamais tirés. Tout le monde répond sur la même statistique à chaque manche.</p>
    <p className="notice">Il faut au moins deux cartes uniques avec des statistiques différentes. Les cartes et leurs valeurs viennent de ton inventaire.</p>
    <div className="columns">
      <article className="option"><h3 className="section-title">Créer un salon privé</h3><p className="hint">Crée un code à partager à tes amis.</p><button className="btn primary wide" disabled={busy} onClick={() => void createGame(false)}>Créer un salon</button></article>
      <article className="option"><h3 className="section-title">Partie publique</h3><p className="hint">Rejoins une salle publique en attente ou ouvre-en une nouvelle.</p><button className="btn secondary wide" disabled={busy} onClick={() => void joinQueue()}>Rejoindre la file</button></article>
    </div>
    <form className="bid-controls" style={{ marginTop: 16 }} onSubmit={event => void joinExistingGame(event)}><input className="input" aria-label="Code du salon" value={joinCode} maxLength={6} onChange={event => setJoinCode(event.target.value.toUpperCase())} placeholder="Code du salon"/><button className="btn secondary" disabled={busy || joinCode.trim().length !== 6}>Rejoindre</button></form>
    {error && <p className="notice error">{error}</p>}{notice && <p className="notice">{notice}</p>}
  </section>;

  const game = snapshot.game;
  const question = snapshot.question;
  const topScore = Math.max(0, ...snapshot.players.map(player => player.score));
  const winners = snapshot.players.filter(player => player.score === topScore);
  return <section className="panel lobby">
    <div className="history-head"><div><div className="eyebrow">Bataille de stats · {game.is_public ? "file publique" : "salon privé"}</div><h2 className="section-title">{game.status === "waiting" ? "Salle d’attente" : game.status === "finished" ? "Partie terminée" : `Manche ${game.round_no}/${game.round_total}`}</h2></div><span className="pill">{game.player_count}/8 joueurs</span></div>
    <div className="notice"><b>Code : {game.code}</b><p>{game.status === "waiting" ? "Partage ce code. La partie démarre quand l’hôte le décide." : game.status === "active" ? "Sans minuterie : attends que tout le monde ait répondu." : "Résultats sauvegardés dans la base."}</p><div className="bid-actions"><button className="btn secondary" onClick={() => void copyCode()}>Copier le code</button>{game.status === "waiting" && <button className="btn secondary" disabled={busy} onClick={() => void leaveWaitingGame()}>Quitter le salon</button>}</div></div>
    <div className="columns" style={{ marginTop: 14 }}>
      <article className="option"><h3 className="section-title">Joueurs et scores</h3>{snapshot.players.map(player => <div className="player-row" key={player.user_id}><div><b>{player.seat}. {player.username}{player.user_id === userId ? " (toi)" : ""}</b><div className="hint">{game.status === "waiting" ? "Dans le salon" : player.answered ? "A répondu" : "Réfléchit…"}</div></div><span className="pill">{player.score} pt{player.score === 1 ? "" : "s"}</span></div>)}<p className="hint">Le salon accepte jusqu’à 8 joueurs. Il faut au moins 2 joueurs pour démarrer.</p>{game.status === "waiting" && game.is_host && <button className="btn primary wide" disabled={busy || game.player_count < 2} onClick={() => void startGame()}>Démarrer la partie</button>}</article>
      <article className="option"><h3 className="section-title">{game.status === "waiting" ? "En attente" : game.status === "finished" ? "Classement final" : question ? `Quelle carte a le plus en ${question.stat_label} ?` : "Chargement de la manche…"}</h3>
        {game.status === "waiting" && <p className="hint">Les participants doivent avoir au moins deux cartes uniques. L’hôte peut lancer la partie à partir de deux joueurs.</p>}
        {game.status === "active" && question && <><p className="hint">Choisis le personnage qui a la valeur la plus élevée dans cette statistique. Les valeurs ne s’affichent qu’après ta réponse.</p><div className="collection">{[question.left_card,question.right_card].map(card => <button className="owned" type="button" key={card.id} disabled={busy || question.has_answered} onClick={() => void submitAnswer(card.id)} style={{ cursor: question.has_answered ? "default" : "pointer", border: question.has_answered && question.correct_card_id === card.id ? "2px solid #7de3aa" : undefined }}><img src={card.portrait_path} alt={card.name} loading="eager" decoding="async" style={{ width: "100%", height: 260, objectFit: "contain" }}/><p>{card.name}</p><small>{rarityNames[card.rarity] ?? card.rarity}{question.has_answered ? ` · ${card.value}` : ""}</small></button>)}</div>
          {question.has_answered && <p className={question.is_correct ? "notice" : "notice error"}>{question.is_correct ? "Bonne réponse ! +1 point." : "Mauvaise réponse. La bonne carte est encadrée en vert."}</p>}
          {!question.has_answered && <p className="hint">Clique sur une carte pour répondre. Tu ne pourras pas modifier ton choix.</p>}
          <p className="hint">Réponses reçues : {game.answered_count}/{game.player_count}</p>
          {game.can_advance && <button className="btn primary wide" disabled={busy} onClick={() => void advanceRound()}>{game.round_no === game.round_total ? "Terminer et distribuer les récompenses" : "Passer à la manche suivante"}</button>}
        </>}
        {game.status === "finished" && <><p className="notice"><b>{winners.map(player => player.username).join(", ")}</b> {winners.length > 1 ? "sont à égalité" : "remporte la partie"} avec {topScore} point{topScore === 1 ? "" : "s"}.</p>{snapshot.my_reward && <p className="hint">{snapshot.my_reward.winner ? "Récompense de victoire" : "Récompense de participation"} : +{numberFormat.format(snapshot.my_reward.coins)} Coins{snapshot.my_reward.winner && snapshot.my_reward.coins > 100 ? " (bonus de première victoire quotidienne inclus)" : ""}.</p>}<button className="btn secondary wide" onClick={() => { window.localStorage.removeItem(STORAGE_KEY); setSnapshot(null); setGameId(""); }}>Retour au jeu</button></>}
      </article>
    </div>
    {error && <p className="notice error">{error}</p>}{notice && <p className="notice">{notice}</p>}
  </section>;
}

