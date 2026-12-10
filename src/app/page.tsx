"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Clipboard, Crown, DoorOpen, Eye, Link2, LockKeyhole, ShieldCheck, Sparkles, Swords, Users } from "lucide-react";
import { ensureIdentity, getSupabase, rpc } from "@/lib/supabase";
import type { AnimeStatKey, OnePieceStatKey, RoomState } from "@/lib/types";

const ROOM_KEY = "pokedraft-room-id", NICK_KEY = "pokedraft-nickname";
const money = new Intl.NumberFormat("fr-FR");
let portraitFetchChain: Promise<unknown> = Promise.resolve();
let portraitLastRequestAt = 0;
type PortraitResponse = { image_url?: unknown; image_urls?: unknown } | null;
const portraitResponseCache = new Map<string, Promise<PortraitResponse>>();
const portraitImageCache = new Map<string, string[]>();
function fetchPortraitData(url:string,throttle=false) {
  const cached=portraitResponseCache.get(url);
  if(cached)return cached;
  const load=async():Promise<PortraitResponse>=>{
    if(throttle){
      const delay=Math.max(0,450-(Date.now()-portraitLastRequestAt));
      if(delay)await new Promise(resolve=>window.setTimeout(resolve,delay));
      portraitLastRequestAt=Date.now();
    }
    const response=await fetch(url);
    return response.ok?response.json():null;
  };
  const request=throttle?portraitFetchChain.then(load):load();
  portraitResponseCache.set(url,request);
  if(throttle)portraitFetchChain=request.then(()=>undefined,()=>undefined);
  void request.catch(()=>{if(portraitResponseCache.get(url)===request)portraitResponseCache.delete(url);});
  return request;
}
type AuctionResult={round_no:number;pokemon:{display_name:string;sprite:string};winner_id:string|null;winner_name:string|null;price:number};

export default function Home() {
  const [nickname,setNickname]=useState(""),[joinCode,setJoinCode]=useState(""),[mode,setMode]=useState<"turn_based"|"blind"|"clue_roulette"|"one_piece_draft"|"one_piece_auction"|"one_piece_stats"|"one_piece_guess"|"anime_auction"|"anime_stats"|"demon_slayer_draft"|"dragon_ball_draft"|"jujutsu_kaisen_draft"|"bleach_draft">("turn_based");
  const [state,setState]=useState<RoomState|null>(null),[results,setResults]=useState<AuctionResult[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[toast,setToast]=useState("");
  const [bid,setBid]=useState(500),[now,setNow]=useState(Date.now()),[selected,setSelected]=useState<string[]>([]),[onlineIds,setOnlineIds]=useState<string[]>([]),[identityReady,setIdentityReady]=useState(false),[configMissing,setConfigMissing]=useState(false);

  const refresh=useCallback(async(roomId?:string)=>{
    const id=roomId??localStorage.getItem(ROOM_KEY)??undefined;if(!id)return;
    try{const base=await rpc<RoomState>("get_room_state",{p_room:id});let value:RoomState=base;
      if(base.room.mode==="one_piece_draft")value=base.room.status!=="waiting"?{...base,one_piece:await rpc<NonNullable<RoomState["one_piece"]>>("get_one_piece_state",{p_room:id})}:{...base,one_piece:null};
      if(base.room.mode==="one_piece_auction")value=base.room.status!=="waiting"?{...base,one_piece_auction:await rpc<NonNullable<RoomState["one_piece_auction"]>>("get_one_piece_auction_state",{p_room:id})}:{...base,one_piece_auction:null};
      if(base.room.mode==="anime_auction")value=base.room.status!=="waiting"?{...base,anime_auction:await rpc<NonNullable<RoomState["anime_auction"]>>("get_anime_auction_state",{p_room:id})}:{...base,anime_auction:null};
      if(base.room.mode==="anime_stats")value=base.room.status!=="waiting"?{...base,anime_stats:await rpc<NonNullable<RoomState["anime_stats"]>>("get_anime_stats_state",{p_room:id})}:{...base,anime_stats:null};
      if(base.room.mode==="one_piece_stats")value=base.room.status!=="waiting"?{...base,one_piece_stats:await rpc<NonNullable<RoomState["one_piece_stats"]>>("get_one_piece_stats_state",{p_room:id})}:{...base,one_piece_stats:null};
      if(base.room.mode==="one_piece_guess")value=base.room.status!=="waiting"?{...base,one_piece_guess:await rpc<NonNullable<RoomState["one_piece_guess"]>>("get_one_piece_guess_state",{p_room:id})}:{...base,one_piece_guess:null};
      if(base.room.mode==="demon_slayer_draft")value=base.room.status!=="waiting"?{...base,demon_slayer:await rpc<NonNullable<RoomState["demon_slayer"]>>("get_demon_slayer_state",{p_room:id})}:{...base,demon_slayer:null};
      if(base.room.mode==="dragon_ball_draft")value=base.room.status!=="waiting"?{...base,dragon_ball:await rpc<NonNullable<RoomState["dragon_ball"]>>("get_dragon_ball_state",{p_room:id})}:{...base,dragon_ball:null};
      if(base.room.mode==="jujutsu_kaisen_draft")value=base.room.status!=="waiting"?{...base,jujutsu_kaisen:await rpc<NonNullable<RoomState["jujutsu_kaisen"]>>("get_jujutsu_kaisen_state",{p_room:id})}:{...base,jujutsu_kaisen:null};
      if(base.room.mode==="bleach_draft")value=base.room.status!=="waiting"?{...base,bleach:await rpc<NonNullable<RoomState["bleach"]>>("get_bleach_state",{p_room:id})}:{...base,bleach:null};
      const history=await rpc<AuctionResult[]>("get_room_results",{p_room:id});setResults(history);setState(value);setBid(Math.max(500,value.room.current_price+100));localStorage.setItem(ROOM_KEY,id);}
    catch(e){if(roomId)setError(errorText(e));else localStorage.removeItem(ROOM_KEY);}
  },[]);
  useEffect(()=>{
    const saved=localStorage.getItem(NICK_KEY);if(saved)setNickname(saved);
    const code=new URLSearchParams(location.search).get("room");if(code){setJoinCode(code.toUpperCase());localStorage.removeItem(ROOM_KEY);}
    ensureIdentity().then(()=>setIdentityReady(true)).catch(e=>{setConfigMissing(true);setError(errorText(e));});
    const id=new URLSearchParams(location.search).get("room")?null:localStorage.getItem(ROOM_KEY);if(id)void refresh(id);
  },[refresh]);
  useEffect(()=>{if(!state)return;const id=state.room.id,s=getSupabase();
    const channel=s.channel(`room:${id}`,{config:{private:true,presence:{key:state.user_id}}}).on("presence",{event:"sync"},()=>setOnlineIds(Object.values(channel.presenceState()).flat().map((item:any)=>item.user_id)))
      .on("postgres_changes",{event:"*",schema:"public",table:"rooms",filter:`id=eq.${id}`},()=>void refresh(id))
      .on("postgres_changes",{event:"*",schema:"public",table:"public_bids",filter:`room_id=eq.${id}`},()=>void refresh(id))
      .on("postgres_changes",{event:"*",schema:"public",table:"room_players",filter:`room_id=eq.${id}`},()=>void refresh(id)).subscribe(async status=>{if(status==="SUBSCRIBED")await channel.track({user_id:state.user_id});});
    const poll=window.setInterval(()=>void refresh(id),3500);return()=>{clearInterval(poll);setOnlineIds([]);void s.removeChannel(channel);};
  },[state?.room.id,refresh]);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),400);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    if(!state||state.room.status!=="active"||!state.room.deadline_at)return;
    const id=state.room.id,deadline=new Date(state.room.deadline_at).getTime();let sent=false;
    const timer=window.setInterval(()=>{if(!sent&&Date.now()>=deadline){sent=true;void rpc("tick_auction",{p_room:id}).then(()=>refresh(id)).catch(()=>void refresh(id));}},400);
    return()=>clearInterval(timer);
  },[state?.room.id,state?.room.status,state?.room.deadline_at,refresh]);
  useEffect(()=>{
    const draft=state?.room.mode==="one_piece_draft"?state.one_piece:state?.room.mode==="demon_slayer_draft"?state.demon_slayer:state?.room.mode==="dragon_ball_draft"?state.dragon_ball:state?.room.mode==="jujutsu_kaisen_draft"?state.jujutsu_kaisen:state?.room.mode==="bleach_draft"?state.bleach:null;
    if(!state||!draft||!(state.room.mode==="one_piece_draft"||state.room.mode==="demon_slayer_draft"||state.room.mode==="dragon_ball_draft"||state.room.mode==="jujutsu_kaisen_draft"||state.room.mode==="bleach_draft")||state.room.status!=="active"||draft.phase!=="autopick"||!draft.autopick_at)return;
    const id=state.room.id,at=new Date(draft.autopick_at).getTime(),rpcName=state.room.mode==="one_piece_draft"?"one_piece_autopick":state.room.mode==="demon_slayer_draft"?"demon_slayer_autopick":state.room.mode==="dragon_ball_draft"?"dragon_ball_autopick":state.room.mode==="jujutsu_kaisen_draft"?"jujutsu_kaisen_autopick":"bleach_autopick";let sent=false;
    const timer=window.setInterval(()=>{if(!sent&&Date.now()>=at){sent=true;void rpc(rpcName,{p_room:id}).then(()=>refresh(id)).catch(e=>{setError(errorText(e));void refresh(id);});}},350);
    return()=>clearInterval(timer);
  },[state?.room.id,state?.room.mode,state?.room.status,state?.one_piece?.phase,state?.one_piece?.autopick_at,state?.demon_slayer?.phase,state?.demon_slayer?.autopick_at,state?.dragon_ball?.phase,state?.dragon_ball?.autopick_at,state?.jujutsu_kaisen?.phase,state?.jujutsu_kaisen?.autopick_at,state?.bleach?.phase,state?.bleach?.autopick_at,refresh]);
  useEffect(()=>{
    const isAnime=state?.room.mode==="anime_auction";
    const auction=isAnime?state?.anime_auction:state?.room.mode==="one_piece_auction"?state.one_piece_auction:null;
    if(!state||!auction||state.room.status!=="active"||auction.phase!=="autopick"||!auction.autopick_at)return;
    const id=state.room.id,at=new Date(auction.autopick_at).getTime(),rpcName=isAnime?"anime_auction_autopick":"one_piece_auction_autopick";let sent=false;
    const timer=window.setInterval(()=>{if(!sent&&Date.now()>=at){sent=true;void rpc(rpcName,{p_room:id}).then(()=>refresh(id)).catch(e=>{setError(errorText(e));void refresh(id);});}},350);
    return()=>clearInterval(timer);
  },[state?.room.id,state?.room.mode,state?.room.status,state?.one_piece_auction?.phase,state?.one_piece_auction?.autopick_at,state?.anime_auction?.phase,state?.anime_auction?.autopick_at,refresh]);

  const act=async(fn:()=>Promise<unknown>,message?:string)=>{setLoading(true);setError("");setToast("");try{await fn();if(message)setToast(message);if(state)await refresh(state.room.id);}catch(e){setError(errorText(e));}finally{setLoading(false);}};
  const saveNickname=()=>{const name=nickname.trim();if(name.length<2)throw new Error("Choisissez un pseudo de 2 caractères minimum.");localStorage.setItem(NICK_KEY,name);return name;};
  const createRoom=()=>act(async()=>{const data=await rpc<{id:string;code:string}>("create_room",{p_nickname:saveNickname(),p_mode:mode});localStorage.setItem(ROOM_KEY,data.id);await refresh(data.id);});
  const joinRoom=()=>act(async()=>{const id=await rpc<string>("join_room",{p_code:joinCode,p_nickname:saveNickname()});localStorage.setItem(ROOM_KEY,id);await refresh(id);});
  const onePieceDraw=()=>{if(!state)return;void act(()=>rpc("one_piece_draw",{p_room:state.room.id}));};
  const onePieceDecide=(accept:boolean)=>{if(!state)return;void act(()=>rpc("one_piece_decide",{p_room:state.room.id,p_accept:accept}),accept?"Personnage accepté dans l’équipage.":"Personnage refusé.");};
  const onePieceAuctionBid=(amount:number)=>{if(!state)return;void act(()=>rpc("one_piece_auction_bid",{p_room:state.room.id,p_amount:amount}),"Mise enregistrée.");};
  const onePieceAuctionPass=()=>{if(!state)return;void act(()=>rpc("one_piece_auction_pass",{p_room:state.room.id}),"Vous passez. Le personnage revient au meilleur enchérisseur.");};
  const animeAuctionBid=(amount:number)=>{if(!state)return;void act(()=>rpc("anime_auction_bid",{p_room:state.room.id,p_amount:amount}),"Mise enregistrée.");};
  const animeAuctionPass=()=>{if(!state)return;void act(()=>rpc("anime_auction_pass",{p_room:state.room.id}),"Vous passez. Le personnage revient au meilleur enchérisseur.");};
  const onePieceStatsChoose=(stat:OnePieceStatKey)=>{if(!state)return;void act(()=>rpc("one_piece_stats_choose",{p_room:state.room.id,p_stat:stat}));};
  const animeStatsChoose=(stat:AnimeStatKey)=>{if(!state)return;void act(()=>rpc("anime_stats_choose",{p_room:state.room.id,p_stat:stat}));};
  const onePieceGuess=(characterId:string)=>{if(!state)return;void act(async()=>{const result=await rpc<{correct:boolean}>("one_piece_guess_submit",{p_room:state.room.id,p_character_id:characterId});setToast(result.correct?"Bonne réponse ! Vous avez trouvé le personnage adverse.":"Faux.");});};
  const demonSlayerDraw=()=>{if(!state)return;void act(()=>rpc("demon_slayer_draw",{p_room:state.room.id}));};
  const demonSlayerDecide=(accept:boolean)=>{if(!state)return;void act(()=>rpc("demon_slayer_decide",{p_room:state.room.id,p_accept:accept}),accept?"Personnage accepté dans l’équipe.":"Personnage refusé.");};
  const dragonBallDraw=()=>{if(!state)return;void act(()=>rpc("dragon_ball_draw",{p_room:state.room.id}));};
  const dragonBallDecide=(accept:boolean)=>{if(!state)return;void act(()=>rpc("dragon_ball_decide",{p_room:state.room.id,p_accept:accept}),accept?"Personnage accepté dans l’équipe.":"Personnage refusé.");};
  const jujutsuKaisenDraw=()=>{if(!state)return;void act(()=>rpc("jujutsu_kaisen_draw",{p_room:state.room.id}));};
  const jujutsuKaisenDecide=(accept:boolean)=>{if(!state)return;void act(()=>rpc("jujutsu_kaisen_decide",{p_room:state.room.id,p_accept:accept}),accept?"Personnage accepté dans l’équipe.":"Personnage refusé.");};
  const bleachDraw=()=>{if(!state)return;void act(()=>rpc("bleach_draw",{p_room:state.room.id}));};
  const bleachDecide=(accept:boolean)=>{if(!state)return;void act(()=>rpc("bleach_decide",{p_room:state.room.id,p_accept:accept}),accept?"Personnage accepté dans l’équipe.":"Personnage refusé.");};

  const userId=state?.user_id;
  const me=state?.players.find(p=>p.user_id===userId),opponent=state?.players.find(p=>p.user_id!==userId);
  const myTurn=!!state&&state.room.current_turn_user_id===state.user_id;
  const seconds=state?.room.deadline_at?Math.max(0,Math.ceil((new Date(state.room.deadline_at).getTime()-now)/1000)):0;
  const secondsToOpen=state?.room.opens_at?Math.max(0,Math.ceil((new Date(state.room.opens_at).getTime()-now)/1000)):0;
  const minimum=state?Math.max(500,state.room.current_price+100):500;
  const ready=!!state&&state.players.length===2&&state.players.every(p=>p.ready);
  const invite=state?`${location.origin}/?room=${state.room.code}`:"";
  const myCollection=useMemo(()=>state?.collection.filter(x=>x.owner_id===state.user_id)??[],[state]);
  const teamComplete=myCollection.length>=6;
  const exportText=useMemo(()=>myCollection.filter(x=>selected.includes(x.pokemon.id)).map(x=>`${x.pokemon.showdown_name}\n`).join("\n"),[myCollection,selected]);
  const copy=async(text:string,label:string)=>{try{await navigator.clipboard.writeText(text);setToast(`${label} copié.`);window.setTimeout(()=>setToast(""),2200);}catch{setError("Le presse-papiers n’est pas accessible sur cet appareil.");}};
  const toggleTeam=(id:string)=>setSelected(a=>a.includes(id)?a.filter(x=>x!==id):a.length<6?[...a,id]:a);
  const leave=async()=>{if(!state)return;setLoading(true);setError("");try{await rpc("leave_room",{p_room:state.room.id});localStorage.removeItem(ROOM_KEY);setState(null);setResults([]);setSelected([]);setToast("Salon quitté.");}catch(e){setError(errorText(e));}finally{setLoading(false);}};

  return <main className="ambient"><div className="shell">
    <header className="topbar"><div className="brand"><span className="brand-mark">✦</span><span>POKÉ<span className="gradient-text">DRAFT</span></span></div><a className="btn secondary" href="/arena">Compte / Arena</a><span className="pill">{state?.room.mode==="anime_stats"?"✨ ANIME OP · 8 STATS / JOUEUR":state?.room.mode==="one_piece_guess"?"🏴‍☠️ GUESS ONE PIECE":state?.room.mode==="one_piece_stats"?"🏴‍☠️ ONE PIECE · 8 STATS / JOUEUR":state?.room.mode==="anime_auction"?"✨ ANIME OP · ENCHÈRES · 5 PERSOS / ÉQUIPE":state?.room.mode==="one_piece_draft"||state?.room.mode==="one_piece_auction"?"🏴‍☠️ 2 JOUEURS · 5 PERSOS / ÉQUIPE":state?.room.mode==="demon_slayer_draft"?"⚔️ DEMON SLAYER · 5 PERSOS / ÉQUIPE":state?.room.mode==="dragon_ball_draft"?"🐉 DRAGON BALL · 5 PERSOS / ÉQUIPE":state?.room.mode==="jujutsu_kaisen_draft"?"👊 JUJUTSU KAISEN · 5 PERSOS / ÉQUIPE":state?.room.mode==="bleach_draft"?"⚔️ BLEACH · 5 PERSOS / ÉQUIPE":"BÊTA · 2 JOUEURS · 12 LOTS"}</span></header>
    {!state?<>
      <section className="hero"><div className="eyebrow">Le draft Pokémon entre amis</div><h1>Enchérissez.<br/><span className="gradient-text">Composez votre équipe.</span></h1><p className="subtitle">12 Pokémon mystères, 10 000 P$ et un adversaire. Remportez vos enchères, puis choisissez votre équipe pour le combat.</p></section>
      <section className="panel lobby"><label className="field-label" htmlFor="nickname">Votre pseudo</label><input className="input" id="nickname" value={nickname} maxLength={20} placeholder="Ex. Sacha" onChange={e=>setNickname(e.target.value)}/>
        <div className="columns" style={{marginTop:18}}>
          <div className="option"><h2><Sparkles size={17} style={{display:"inline",verticalAlign:"-3px",marginRight:7}}/>Créer un salon</h2><p className="hint">Choisissez les règles, puis partagez le code unique à votre adversaire.</p><label className="field-label" htmlFor="mode">Mode de jeu</label><select className="input select" id="mode" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="turn_based">À tour de rôle</option><option value="blind">Pokémon caché à l’adversaire</option><option value="clue_roulette">Roue d’indices secrète</option><option value="one_piece_draft">One Piece Draft</option><option value="one_piece_auction">One Piece Enchères (sans timer)</option><option value="anime_auction">Enchères Anime OP (74 personnages)</option><option value="one_piece_stats">One Piece · Répartition par stats</option><option value="one_piece_guess">Guess One Piece</option><option value="anime_stats">Anime OP · Répartition par stats</option><option value="demon_slayer_draft">Demon Slayer Draft</option><option value="dragon_ball_draft">Dragon Ball Draft</option><option value="jujutsu_kaisen_draft">Jujutsu Kaisen Draft</option><option value="bleach_draft">Bleach Draft</option></select><button className="btn primary wide" onClick={createRoom} disabled={loading||!identityReady}>Créer la partie <ArrowRight size={16} style={{display:"inline",verticalAlign:"-3px"}}/></button></div>
          <div className="option"><h2><DoorOpen size={17} style={{display:"inline",verticalAlign:"-3px",marginRight:7}}/>Rejoindre un salon</h2><p className="hint">Entrez le code de votre ami ou ouvrez son lien d’invitation.</p><label className="field-label" htmlFor="room-code">Code du salon</label><input className="input" id="room-code" value={joinCode} maxLength={8} placeholder="Ex. 4F8A21C0" onChange={e=>setJoinCode(e.target.value.toUpperCase())}/><button className="btn secondary wide" onClick={joinRoom} disabled={loading||!identityReady||joinCode.trim().length<6}>Rejoindre <ArrowRight size={16} style={{display:"inline",verticalAlign:"-3px"}}/></button><button className="btn secondary wide" onClick={()=>location.assign(joinCode.trim()?"/spectator?room="+encodeURIComponent(joinCode.trim()):"/spectator")}>Rejoindre comme spectateur</button></div>
        </div>
        {configMissing&&<p className="notice">Supabase n’est pas configuré. Ajoutez les variables de <code>.env.example</code> après avoir créé votre projet Supabase.</p>}{error&&<p className="notice error">{error}</p>}{toast&&<p className="notice">{toast}</p>}
      </section>
      <section className="features"><article className="panel feature"><span className="feature-icon">⚖️</span><b>Règles équitables</b><span>Le serveur valide les mises, les budgets et les attributions.</span></article><article className="panel feature"><span className="feature-icon">🔒</span><b>Mode secret</b><span>Les mises restent privées jusqu’à la clôture simultanée.</span></article><article className="panel feature"><span className="feature-icon">📋</span><b>Équipe à exporter</b><span>Sélectionnez jusqu’à six Pokémon gagnés pour Showdown.</span></article></section>
      <p className="footer">Le catalogue initial contient les espèces introduites en 7G. L’export Showdown fournit les espèces choisies sans inventer d’attaques ou de stratégie; la légalité doit être vérifiée dans le format de combat choisi.</p>
    </>:<>
      <div className="room-header"><div><div className="eyebrow">{state.room.status==="waiting"?"Salle d’attente":state.room.status==="finished"?"Partie terminée":state.room.status==="abandoned"?"Partie interrompue":state.room.mode==="anime_stats"?"Anime OP · répartition des stats":state.room.mode==="one_piece_guess"?"Guess One Piece":state.room.mode==="one_piece_stats"?"One Piece · répartition des stats":state.room.mode==="one_piece_auction"?"Enchères One Piece en cours":state.room.mode==="anime_auction"?"Enchères Anime OP en cours":state.room.mode==="one_piece_draft"||state.room.mode==="demon_slayer_draft"||state.room.mode==="dragon_ball_draft"||state.room.mode==="jujutsu_kaisen_draft"||state.room.mode==="bleach_draft"?"Draft en cours":"Enchère en cours"}</div><h1>Salon <span className="gradient-text">{state.room.code}</span></h1></div><div className="copy-row"><button className="btn secondary" onClick={()=>void copy(invite,"Lien d’invitation")}><Link2 size={15} style={{display:"inline",verticalAlign:"-3px"}}/> Inviter joueur</button><button className="btn secondary" onClick={()=>void copy(`${location.origin}/spectator?room=${state.room.code}`,"Lien spectateur")}><Eye size={15} style={{display:"inline",verticalAlign:"-3px"}}/> Inviter spectateur</button><button className="btn secondary" onClick={leave} aria-label="Quitter le salon"><DoorOpen size={16}/></button></div></div>
      {error&&<p className="notice error">{error}</p>}{toast&&<p className="notice">{toast}</p>}
      {state.room.status==="waiting"?<section className="panel lobby"><div className="history-head"><h2 className="section-title">Joueurs prêts</h2><span className="pill">{state.room.mode==="anime_stats"?"✨ ANIME OP STATS":state.room.mode==="one_piece_guess"?"🏴‍☠️ GUESS ONE PIECE":state.room.mode==="one_piece_stats"?"🏴‍☠️ ONE PIECE STATS":state.room.mode==="one_piece_draft"?"🏴‍☠️ ONE PIECE DRAFT":state.room.mode==="one_piece_auction"?"🏴‍☠️ ONE PIECE ENCHÈRES":state.room.mode==="anime_auction"?"✨ ANIME OP ENCHÈRES":state.room.mode==="demon_slayer_draft"?"⚔️ DEMON SLAYER DRAFT":state.room.mode==="dragon_ball_draft"?"🐉 DRAGON BALL DRAFT":state.room.mode==="jujutsu_kaisen_draft"?"👊 JUJUTSU KAISEN DRAFT":state.room.mode==="bleach_draft"?"⚔️ BLEACH DRAFT":state.room.mode==="blind"?"👁️ POKÉMON CACHÉ":"⚔️ À TOUR DE RÔLE"}</span></div>
        {state.players.map(p=><div className="player-row" key={p.user_id}><div className="player-main"><span className="avatar">{p.seat===1?"⭐":"🎒"}</span><div><b>{p.nickname}{p.user_id===state.user_id?" (vous)":""}</b><div className="hint">Joueur {p.seat}</div></div></div><span className="pill">{p.ready?"✓ Prêt":"En attente"}</span></div>)}
        {state.players.length<2&&<p className="notice">Partagez le lien ou le code du salon. La partie commencera après l’arrivée du deuxième joueur.</p>}
        <div className="columns" style={{marginTop:14}}><button className="btn secondary" onClick={()=>void copy(state.room.code,"Code du salon")}><Clipboard size={15} style={{display:"inline",verticalAlign:"-3px"}}/> Copier le code</button><button className="btn primary" disabled={loading||me?.ready} onClick={()=>void act(()=>rpc("set_ready",{p_room:state.room.id,p_ready:true}),"Vous êtes prêt.")}>{me?.ready?"En attente de l’adversaire…":"Je suis prêt"} <Check size={15} style={{display:"inline",verticalAlign:"-3px"}}/></button></div>
        <button className="btn primary wide" disabled={loading||!ready||state.players[0]?.user_id!==state.user_id} onClick={()=>void act(()=>rpc(state.room.mode==="anime_stats"?"start_anime_stats_game":state.room.mode==="anime_auction"?"start_anime_auction_game":state.room.mode==="one_piece_guess"?"start_one_piece_guess_game":state.room.mode==="one_piece_stats"?"start_one_piece_stats_game":state.room.mode==="demon_slayer_draft"?"start_demon_slayer_game":state.room.mode==="dragon_ball_draft"?"start_dragon_ball_game":state.room.mode==="jujutsu_kaisen_draft"?"start_jujutsu_kaisen_game":state.room.mode==="bleach_draft"?"start_bleach_game":"start_game",{p_room:state.room.id}),"La partie commence !")}>Démarrer la partie <ArrowRight size={15} style={{display:"inline",verticalAlign:"-3px"}}/></button><p className="hint" style={{marginTop:10}}>{state.room.mode==="anime_stats"?"À chaque tour, le joueur actif place le personnage tiré dans une statistique encore libre parmi les huit proposées. Les doublons de personnages sont autorisés.":state.room.mode==="one_piece_guess"?"Chaque joueur voit son personnage et le décrit à voix haute. Il tente de deviner le personnage adverse. La première bonne réponse gagne ; une erreur ne termine pas la partie.":state.room.mode==="one_piece_stats"?"À chaque tour, le joueur actif place le personnage tiré dans une stat encore libre. Les doublons sont autorisés. Teach placé en Fruit du démon force le prochain personnage dans cette stat pour le même joueur.":state.room.mode==="anime_auction"?"74 personnages anime/manga/light novel. 10 uniques, 5 par équipe. Budget 500 chacun, ouverture à 10 minimum, surenchères par pas de 10, sans timer. Après une équipe complète, les personnages restants vont à l’autre toutes les 5 secondes.":state.room.mode==="one_piece_auction"?"10 personnages uniques, 5 par équipage. Budget de 500 par joueur, mise d’ouverture obligatoire d’au moins 10, surenchères par pas de 10 et aucun timer.":state.room.mode==="one_piece_draft"||state.room.mode==="demon_slayer_draft"||state.room.mode==="dragon_ball_draft"||state.room.mode==="jujutsu_kaisen_draft"||state.room.mode==="bleach_draft"?"Chaque équipe reçoit 5 personnages. Le personnage tiré est secret pour l’autre joueur : donnez-lui un indice à l’oral. Aucun timer pendant les choix ; après une équipe complète, les personnages restants sont attribués toutes les 5 secondes.":"Chaque joueur commence avec 10 000 P$. 12 Pokémon sont tirés sans doublon, un à la fois. Le joueur qui ouvre les enchères alterne à chaque lot."}</p>
      </section>:<>
        {state.room.mode==="one_piece_draft"&&state.one_piece&&<CharacterDraftGame state={state} draft={state.one_piece} now={now} loading={loading} universe="one_piece" onDraw={onePieceDraw} onDecide={onePieceDecide}/>}
        {state.room.mode==="one_piece_auction"&&state.one_piece_auction&&<CharacterAuctionGame state={state} auction={state.one_piece_auction} loading={loading} onBid={onePieceAuctionBid} onPass={onePieceAuctionPass} universe="one_piece"/>}{state.room.mode==="anime_auction"&&state.anime_auction&&<CharacterAuctionGame state={state} auction={state.anime_auction} loading={loading} onBid={animeAuctionBid} onPass={animeAuctionPass} universe="anime"/>}
        {state.room.mode==="anime_stats"&&state.anime_stats&&<AnimeStatsGame state={state} draft={state.anime_stats} loading={loading} onChoose={animeStatsChoose}/>}{state.room.mode==="one_piece_guess"&&state.one_piece_guess&&<OnePieceGuessGame state={state} game={state.one_piece_guess} loading={loading} onGuess={onePieceGuess}/>}{state.room.mode==="one_piece_stats"&&state.one_piece_stats&&<OnePieceStatsGame state={state} draft={state.one_piece_stats} loading={loading} onChoose={onePieceStatsChoose}/>}
        {state.room.mode==="demon_slayer_draft"&&state.demon_slayer&&<CharacterDraftGame state={state} draft={state.demon_slayer} now={now} loading={loading} universe="demon_slayer" onDraw={demonSlayerDraw} onDecide={demonSlayerDecide}/>}
        {state.room.mode==="dragon_ball_draft"&&state.dragon_ball&&<CharacterDraftGame state={state} draft={state.dragon_ball} now={now} loading={loading} universe="dragon_ball" onDraw={dragonBallDraw} onDecide={dragonBallDecide}/>}
        {state.room.mode==="jujutsu_kaisen_draft"&&state.jujutsu_kaisen&&<CharacterDraftGame state={state} draft={state.jujutsu_kaisen} now={now} loading={loading} universe="jujutsu_kaisen" onDraw={jujutsuKaisenDraw} onDecide={jujutsuKaisenDecide}/>}
        {state.room.mode==="bleach_draft"&&state.bleach&&<CharacterDraftGame state={state} draft={state.bleach} now={now} loading={loading} universe="bleach" onDraw={bleachDraw} onDecide={bleachDecide}/>}
        {state.room.status==="active"&&state.room.mode!=="one_piece_draft"&&state.room.mode!=="one_piece_auction"&&state.room.mode!=="anime_auction"&&state.room.mode!=="anime_stats"&&state.room.mode!=="one_piece_guess"&&state.room.mode!=="one_piece_stats"&&state.room.mode!=="demon_slayer_draft"&&state.room.mode!=="dragon_ball_draft"&&state.room.mode!=="jujutsu_kaisen_draft"&&state.room.mode!=="bleach_draft"&&<div className="game-grid"><section className="panel pokemon-card"><div className="lot"><span>LOT {state.room.round_no}/{state.room.round_total}</span><span className="timer">{state.room.admin_round?"∞":`00:${String(seconds).padStart(2,"0")}`}</span></div>
          {secondsToOpen>0&&<p className="notice">Prochain Pokémon dans {secondsToOpen} seconde{secondsToOpen>1?"s":""}…</p>}
          {state.room.admin_round&&<p className="notice"><b>Manche administrateur · sans timer · aucun indice</b></p>}
          {state.room.mode==="clue_roulette"&&!state.room.admin_round&&state.room.clue&&<div className="notice"><b>Indice {state.room.clue.number}/6 · {state.room.clue.label}</b><div>{state.room.clue.number===4?`${state.room.clue.weight_kg??"Poids indisponible"} kg · ${(state.room.clue.types??[]).join(" / ")}`:Array.isArray(state.room.clue.value)?state.room.clue.value.join(" / "):state.room.clue.value===null||state.room.clue.value===undefined?"Aucune information":`${state.room.clue.value}${state.room.clue.unit?` ${state.room.clue.unit}`:""}`}</div></div>}
          {state.room.current_pokemon?<><div className="pokemon-art"><img src={state.room.current_pokemon.sprite} alt={state.room.current_pokemon.display_name}/></div><h2 className="pokemon-name">{state.room.current_pokemon.display_name}</h2><div className="type-row">{state.room.current_pokemon.types.map(t=><span className="type" key={t}>{t}</span>)}<span className="type">N° {state.room.current_pokemon.national_dex}</span></div></>:<div className="pokemon-art" style={{minHeight:180,display:"grid",placeItems:"center",textAlign:"center"}}><div><div style={{fontSize:40}}>❔</div><b>Pokémon masqué pour vous</b><div className="hint" style={{marginTop:6}}>{state.room.admin_round?"Manche administrateur : aucun indice n’est distribué.":state.room.mode==="clue_roulette"?"La roue attribue un indice secret à chaque joueur.":"Votre adversaire le voit. Les enchères restent publiques."}</div></div></div>}
          <div className="bid-box"><div className="history-head"><div><span className="hint">Mise actuelle</span><div className="budget">{money.format(state.room.current_price)} P$</div></div><span className="pill">{state.room.admin_round?(myTurn?"🛡️ Manche admin · à vous":"🛡️ Manche administrateur"):state.room.mode==="blind"?(state.room.current_pokemon?"👁️ Vous voyez le Pokémon":"🙈 Pokémon masqué"):myTurn?"À vous de jouer":`Tour de ${opponent?.nickname??"l’adversaire"}`}</span></div>
            <p className="hint">{state.room.admin_round?(state.room.current_price?`Surenchère minimale : ${money.format(minimum)} P$`:`Mise minimale : 500 P$ · Passez sans mise pour terminer le lot.`):state.room.current_price?`Surenchère minimale : ${money.format(minimum)} P$`:"Mise minimale : 500 P$"} · Départ par {state.players.find(p=>p.user_id===state.room.starter_user_id)?.nickname??"…"}</p><div className="bid-controls"><input className="input" type="number" min={minimum} step={100} value={bid} onChange={e=>setBid(Number(e.target.value))}/><button className="btn primary" disabled={loading||!myTurn||secondsToOpen>0||teamComplete||(me?.budget??0)<500||bid<minimum||bid>(me?.budget??0)} onClick={()=>void act(()=>rpc("place_bid",{p_room:state.room.id,p_amount:bid,p_request:crypto.randomUUID()}))}>Miser</button></div><div className="bid-actions"><button className="btn secondary" disabled={loading||!myTurn||secondsToOpen>0} onClick={()=>void act(()=>rpc("pass_auction",{p_room:state.room.id}),"Vous passez votre tour.")}>Passer</button><span className="hint" style={{alignSelf:"center",textAlign:"right"}}>{secondsToOpen>0?`Le lot s’ouvre dans ${secondsToOpen} s.`:teamComplete?"Votre équipe a déjà 6 Pokémon.":(me?.budget??0)<500?(state.room.admin_round?"Budget trop bas pour miser.":"Budget trop bas : le lot se clôturera au délai."):state.room.admin_round?"Aucun timer · +100 P$ minimum.":"Chaque surenchère : +100 P$ minimum."}</span></div>
          </div></section>
          <aside className="panel side"><h2 className="section-title"><Users size={16} style={{display:"inline",verticalAlign:"-3px",marginRight:6}}/>Dresseurs</h2>{state.players.map(p=><div className="player-row" key={p.user_id}><div className="player-main"><span className="avatar">{p.user_id===state.room.starter_user_id?<Crown size={16}/>:<Swords size={15}/>}</span><div><b>{p.nickname}{p.user_id===state.user_id?" (vous)":""}</b><div className="hint">{p.user_id===state.room.starter_user_id?"Ouvre ce lot":"Adversaire"}</div></div></div><div style={{textAlign:"right"}}><div className="budget">{money.format(p.budget)} P$</div><small className="muted">{onlineIds.includes(p.user_id)?"● connecté":"○ hors ligne"}</small></div></div>)}
            <div style={{marginTop:18}}><h3 className="section-title">Historique des mises</h3><div className="bid-log">{state.bids.filter(b=>b.amount>0).slice(-10).reverse().map(b=><div className="bid-line" key={b.id}><span>{b.nickname}</span><b>{money.format(b.amount)} P$</b></div>)}{state.bids.length===0&&<p className="hint">Aucune mise publique pour le moment.</p>}{state.room.mode==="blind"&&<p className="hint">Les mises secrètes apparaissent ici seulement après clôture du lot.</p>}</div></div><div className="notice"><LockKeyhole size={14} style={{display:"inline",verticalAlign:"-3px",marginRight:5}}/>{state.room.admin_round?"Le serveur arbitre les mises; aucun compte à rebours pour cette manche.":"Le serveur arbitre les mises et le compte à rebours."}</div>
          </aside></div>}
        {state.room.mode!=="one_piece_draft"&&state.room.mode!=="one_piece_auction"&&state.room.mode!=="anime_auction"&&state.room.mode!=="anime_stats"&&state.room.mode!=="one_piece_guess"&&state.room.mode!=="one_piece_stats"&&state.room.mode!=="demon_slayer_draft"&&state.room.mode!=="dragon_ball_draft"&&state.room.mode!=="jujutsu_kaisen_draft"&&state.room.mode!=="bleach_draft"&&results.length>0&&<section className="panel history"><div className="history-head"><h2 className="section-title">Résultats des lots clôturés</h2><span className="hint">Dernier résultat d’abord</span></div><div className="collection">{[...results].reverse().map(r=><div className="owned" key={r.round_no}><img src={r.pokemon.sprite} alt=""/><p>Lot {r.round_no} · {r.pokemon.display_name}</p><small>{r.winner_name?`${r.winner_name} · ${money.format(r.price)} P$`:"Sans gagnant"}</small></div>)}</div></section>}
        {state.room.status==="finished"&&state.room.mode!=="one_piece_draft"&&state.room.mode!=="one_piece_auction"&&state.room.mode!=="anime_auction"&&state.room.mode!=="anime_stats"&&state.room.mode!=="one_piece_guess"&&state.room.mode!=="one_piece_stats"&&state.room.mode!=="demon_slayer_draft"&&state.room.mode!=="dragon_ball_draft"&&state.room.mode!=="jujutsu_kaisen_draft"&&state.room.mode!=="bleach_draft"&&<section className="panel history"><h2 className="section-title">🏆 Partie terminée · budgets finaux</h2>{state.players.map(p=><p key={p.user_id}>{p.nickname} — <b>{money.format(p.budget)} P$</b> restants · {state.collection.filter(x=>x.owner_id===p.user_id).length} Pokémon</p>)}</section>}
        {state.room.status==="abandoned"&&<p className="notice error">Un joueur a quitté la partie. Le salon est interrompu.</p>}
        {state.room.status!=="abandoned"&&state.room.mode!=="one_piece_draft"&&state.room.mode!=="one_piece_auction"&&state.room.mode!=="anime_auction"&&state.room.mode!=="anime_stats"&&state.room.mode!=="one_piece_guess"&&state.room.mode!=="one_piece_stats"&&state.room.mode!=="demon_slayer_draft"&&state.room.mode!=="dragon_ball_draft"&&state.room.mode!=="jujutsu_kaisen_draft"&&state.room.mode!=="bleach_draft"&&<section className="panel history"><div className="history-head"><div><h2 className="section-title">Collection remportée</h2><span className="hint">Choisissez jusqu’à six Pokémon pour votre équipe.</span></div><span className="pill">{selected.length}/6 sélectionnés</span></div>
          {myCollection.length?<><div className="collection">{myCollection.map(x=><div className="owned" key={x.pokemon.id}><img src={x.pokemon.sprite} alt=""/><p>{x.pokemon.display_name}</p><small>{money.format(x.price)} P$</small><label><input type="checkbox" checked={selected.includes(x.pokemon.id)} onChange={()=>toggleTeam(x.pokemon.id)} disabled={!selected.includes(x.pokemon.id)&&selected.length>=6}/> Équipe</label></div>)}</div>{selected.length>0&&<div className="bid-actions" style={{marginTop:16}}><span className="pill">Format visé : Gen 7 OU</span><button className="btn secondary" onClick={()=>void copy(exportText,"Texte Showdown")}>Copier l’équipe <Clipboard size={15} style={{display:"inline",verticalAlign:"-3px"}}/></button></div>}<p className="hint" style={{marginTop:12}}>L’export contient seulement les espèces choisies. Aucun set (attaques, talent, objet, EV) n’est inventé. La légalité Gen 7 OU n’est pas vérifiée automatiquement : contrôlez l’équipe dans Showdown avant le combat.</p></>:<p className="hint">Vos Pokémon remportés apparaîtront ici. L’export Showdown n’inventera pas de set.</p>}
          <h3 className="section-title" style={{marginTop:24}}>Tous les Pokémon remportés</h3><div className="collection">{state.collection.map(x=><div className="owned" key={x.pokemon.id}><img src={x.pokemon.sprite} alt=""/><p>{x.pokemon.display_name}</p><small>{x.owner_name} · {money.format(x.price)} P$</small></div>)}</div>
        </section>}
      </>}
    </>}
    <footer className="footer"><ShieldCheck size={14} style={{display:"inline",verticalAlign:"-3px",marginRight:5}}/>Budgets, tirages et résultats sont validés en base de données. Connexion : {identityReady?"établie":"en cours"}.</footer>
  </div></main>;
}
function errorText(e:unknown){return e instanceof Error?e.message:"Une erreur est survenue. Réessayez dans un instant.";}

function CharacterAuctionGame({state,auction,loading,onBid,onPass,universe}:{state:RoomState;auction:NonNullable<RoomState["one_piece_auction"]>|NonNullable<RoomState["anime_auction"]>;loading:boolean;onBid:(amount:number)=>void;onPass:()=>void;universe:"one_piece"|"anime"}){
  const [amount,setAmount]=useState(10);
  const [introFinished,setIntroFinished]=useState(false);
  useEffect(()=>{setAmount(auction.current_bid===0?10:auction.current_bid+10);},[auction.auction_no,auction.current_bid]);
  const me=state.players.find(player=>player.user_id===state.user_id);
  const turnPlayer=state.players.find(player=>player.user_id===auction.current_turn_user_id);
  const leader=state.players.find(player=>player.user_id===auction.high_bidder_id);
  const autopickPlayer=state.players.find(player=>player.user_id===auction.autopick_user_id);
  const currentTeam=auction.teams.find(team=>team.user_id===state.user_id);
  const orderedTeams=[...auction.teams].sort((a,b)=>Number(b.user_id===state.user_id)-Number(a.user_id===state.user_id));
  const currentCharacterId=auction.phase==="finished"?null:auction.current_character?.id;
  const introVideo=universe==="one_piece"?(auction.current_character?.id==="crocodile"?"/videos/one-piece/crocodile.mp4":auction.current_character?.id==="luffy"?"/videos/one-piece/luffy.mp4":auction.current_character?.id==="shanks"?"/videos/one-piece/shanks.mp4":auction.current_character?.id==="roger"?"/videos/one-piece/roger.mp4":null):null;
  useEffect(()=>{setIntroFinished(!introVideo);},[auction.auction_no,introVideo]);
  const teamCount=currentTeam?.characters.length??0;
  const maximumBid=Math.max(0,(me?.budget??0)-Math.max(4-teamCount,0)*10);
  const minimumBid=auction.current_bid===0?10:auction.current_bid+10;
  const canAfford=maximumBid>=minimumBid;
  return <section className="panel history">
    <div className="history-head"><div><div className="eyebrow">{universe==="one_piece"?"🏴‍☠️ One Piece":"✨ Anime OP"} · enchères publiques</div><h2 className="section-title">Personnage {auction.auction_no}/10</h2></div><span className="pill">{auction.phase==="autopick"?"Attribution auto · 5 s":"Mises sans timer"}</span></div>
    {auction.phase==="finished"?<div className="notice"><b>Enchères terminées !</b><p>Chaque joueur a constitué son équipage de cinq personnages.</p></div>:<>
      {auction.current_character&&introVideo&&!introFinished&&<div className="pokemon-card" style={{margin:"16px 0",textAlign:"center",padding:16}}><p className="hint">Extrait d’entrée de {auction.current_character.name} · le lecteur peut demander un clic sur ▶ pour démarrer le son.</p><video key={introVideo} src={introVideo} controls autoPlay playsInline onEnded={()=>setIntroFinished(true)} onError={()=>setIntroFinished(true)} style={{display:"block",width:"100%",maxHeight:420,margin:"0 auto",borderRadius:14,background:"#050914"}}/></div>}
      {auction.current_character&&(!introVideo||introFinished)&&<div className="pokemon-card" style={{margin:"16px 0",textAlign:"center"}}><CharacterPortrait universe={universe} name={universe==="anime"?auction.current_character.name:auction.current_character.search_name??auction.current_character.name} searchName={auction.current_character.search_name} label={auction.current_character.name}/><h2 className="pokemon-name">{auction.current_character.name}</h2></div>}
      {auction.phase==="bidding"&&<div className="notice"><b>{auction.current_bid===0&&auction.high_bidder_id===null?`${turnPlayer?.nickname??"Le joueur désigné"} doit ouvrir l’enchère.`:auction.current_bid===0&&leader?`${leader.nickname} ouvre automatiquement à 0.`:leader?`${leader.nickname} propose ${money.format(auction.current_bid)}.`:"Enchère en cours."}</b><p>{auction.current_bid===0&&auction.high_bidder_id===null?"Mise d’ouverture minimale : 10.":auction.current_bid===0&&leader?`${turnPlayer?.nickname??"L’adversaire"} peut passer et lui laisser le personnage gratuitement, ou miser au moins 10 pour le prendre.`:`À ${turnPlayer?.nickname??"l’adversaire"} de surenchérir d’au moins 10 ou de passer.`} Pas de minuterie pendant les mises.</p></div>}
      {auction.phase==="autopick"&&<div className="notice"><b>Équipe complète.</b><p>Les personnages restants vont gratuitement à {autopickPlayer?.nickname??"l’autre joueur"}, un toutes les 5 secondes. Prochain personnage dans {auction.autopick_at?Math.max(0,Math.ceil((new Date(auction.autopick_at).getTime()-Date.now())/1000)):5} s.</p></div>}
      {state.room.status==="abandoned"&&<p className="notice error">Partie interrompue : les enchères sont fermées.</p>}
      {state.room.status==="active"&&auction.phase==="bidding"&&auction.is_current_turn&&<div className="bid-box" style={{marginTop:14}}><label className="field-label" htmlFor="one-piece-bid">{auction.current_bid===0?"Votre mise d’ouverture (minimum 10)":"Votre prochaine mise (minimum +10)"}</label><div className="bid-controls"><input className="input" id="one-piece-bid" type="number" min={minimumBid} max={maximumBid} step={10} value={amount} disabled={teamCount>=5} onChange={event=>setAmount(Number(event.target.value))}/><button className="btn primary" disabled={loading||teamCount>=5||amount<minimumBid||amount>maximumBid||amount%10!==0} onClick={()=>onBid(amount)}>{auction.current_bid===0?"Ouvrir l’enchère":"Surenchérir"}</button></div><div className="bid-actions" style={{marginTop:10}}><button className="btn secondary" disabled={loading||auction.high_bidder_id===null} onClick={onPass}>Passer · laisser le personnage</button><span className="hint">{teamCount>=5?"Votre équipe est complète : passez pour laisser l’autre joueur gagner ce personnage.":canAfford?"Votre tour, sans limite de temps.":"Votre budget ne permet pas de surenchérir : vous pouvez passer."}</span></div></div>}
      {state.room.status==="active"&&auction.phase==="bidding"&&!auction.is_current_turn&&<p className="notice">En attente de {turnPlayer?.nickname??"l’autre joueur"}… Aucun timer ne mettra fin à l’enchère.</p>}
      {auction.bids.length>0&&<div style={{marginTop:14}}><h3 className="section-title">Mises de ce personnage</h3><div className="bid-log">{[...auction.bids].reverse().map(bid=><div className="bid-line" key={bid.id}><span>{bid.nickname}</span><b>{money.format(bid.amount)}</b></div>)}</div></div>}
    </>}
    <div className="columns" style={{marginTop:18}}>{orderedTeams.map(team=>{const characters=team.characters.filter(character=>character.id!==currentCharacterId);return <article className="option" key={team.user_id}><div className="history-head"><div><h3 className="section-title">{universe==="one_piece"?"Équipage":"Équipe"} de {team.nickname}{team.user_id===state.user_id?" (vous)":""}</h3><b className="budget">{money.format(team.budget)} restants</b></div><span className="pill">{team.characters.length}/5</span></div>{characters.length?<div className="collection">{characters.map(character=><div className="owned" key={character.id}><CharacterPortrait universe={universe} name={universe==="anime"?character.name:character.search_name??character.name} searchName={character.search_name} label={character.name}/><p>{character.name}</p><small>{money.format(character.price)} dépensés</small></div>)}</div>:<p className="hint">{team.characters.length?"Le personnage courant est affiché au-dessus.":"Pas encore de personnage pour le moment."}</p>}</article>})}</div>
  </section>;
}

const ONE_PIECE_STATS: Array<{key:OnePieceStatKey;label:string}> = [
  {key:"strength",label:"Force"},{key:"speed",label:"Vitesse"},{key:"iq",label:"IQ"},{key:"resistance",label:"Résistance"},
  {key:"devil_fruit",label:"Fruit du démon"},{key:"race",label:"Race"},{key:"haki",label:"Haki"},{key:"weapon",label:"Arme"},
];

function OnePieceStatsGame({state,draft,loading,onChoose}:{state:RoomState;draft:NonNullable<RoomState["one_piece_stats"]>;loading:boolean;onChoose:(stat:OnePieceStatKey)=>void}){
  const active=state.players.find(player=>player.user_id===draft.active_player_id);
  const orderedTeams=[...draft.teams].sort((a,b)=>Number(b.user_id===state.user_id)-Number(a.user_id===state.user_id));
  return <section className="panel history">
    <div className="history-head"><div><div className="eyebrow">🏴‍☠️ One Piece · répartition par stats</div><h2 className="section-title">Tour {draft.pick_no}</h2></div><span className="pill">Sans timer · doublons permis</span></div>
    {draft.phase==="finished"?<p className="notice"><b>Partie terminée !</b> Les huit statistiques sont remplies pour les deux joueurs.</p>:<>
      {draft.current_character&&<div className="pokemon-card" style={{margin:"14px 0",textAlign:"center"}}><p className="eyebrow">Personnage tiré pour {active?.nickname??"le joueur actif"}</p><CharacterPortrait universe="one_piece" name={draft.current_character.search_name??draft.current_character.name} label={draft.current_character.name}/><h2 className="pokemon-name">{draft.current_character.name}</h2></div>}
      {draft.forced_player_id&&<p className="notice"><b>Règle de Teach :</b> le prochain personnage va automatiquement dans Fruit du démon pour {state.players.find(player=>player.user_id===draft.forced_player_id)?.nickname??"le même joueur"}.</p>}
      {!draft.is_active_player?<p className="notice">C’est au tour de {active?.nickname??"l’adversaire"} de placer ce personnage.</p>:draft.is_forced_player?<div className="notice"><b>Attribution forcée.</b> Aucun choix de statistique pour ce tour.</div>:<p className="notice">À vous de choisir la statistique dans laquelle placer le personnage.</p>}
      {draft.is_active_player&&<div className="columns" style={{marginTop:12}}>{ONE_PIECE_STATS.map(stat=>{
        const alreadyFilled=draft.teams.find(team=>team.user_id===draft.active_player_id)?.stats[stat.key]?.length??0;
        const isForced=draft.is_forced_player;
        const isForcedTarget=isForced&&stat.key==="devil_fruit";
        return <button key={stat.key} className={alreadyFilled&&!isForcedTarget||isForced&&stat.key!=="devil_fruit"?"btn secondary":"btn primary"} disabled={loading||Boolean(alreadyFilled)&&!isForcedTarget||Boolean(isForced)&&stat.key!=="devil_fruit"} onClick={()=>onChoose(stat.key)}>{stat.label}{alreadyFilled?` · ${alreadyFilled}`:""}{isForcedTarget?" · imposé":""}</button>;
      })}</div>}
    </>}
    <div className="columns" style={{marginTop:18}}>{orderedTeams.map(team=>{
      const filled=ONE_PIECE_STATS.filter(stat=>team.stats[stat.key]?.length).length;
      return <article className="option" key={team.user_id}>
        <div className="history-head"><h3 className="section-title">Équipe de {team.nickname}{team.user_id===state.user_id?" (vous)":""}</h3><span className="pill">{filled}/8 stats</span></div>
        <div className="collection">{ONE_PIECE_STATS.map(stat=>{
          const characters=team.stats[stat.key]??[];
          return <div className="owned" key={`${team.user_id}-${stat.key}`}><b>{stat.label}</b>{characters.length?characters.map((character,index)=><div key={`${character.id}-${index}`}><CharacterPortrait universe="one_piece" name={character.search_name??character.name} label={character.name}/><p>{character.name}</p></div>):<p className="hint">À remplir</p>}</div>;
        })}</div>
      </article>;
    })}</div>
  </section>;
}

const ANIME_STATS:Array<{key:AnimeStatKey;label:string}>=[
  {key:"strength",label:"Force"},{key:"speed",label:"Speed"},{key:"iq",label:"IQ"},{key:"battle_iq",label:"BattleIQ"},
  {key:"ability",label:"Ability"},{key:"durability",label:"Durabilité"},{key:"weapon",label:"Arme"},{key:"ally",label:"Allié"},
];

function AnimeStatsGame({state,draft,loading,onChoose}:{state:RoomState;draft:NonNullable<RoomState["anime_stats"]>;loading:boolean;onChoose:(stat:AnimeStatKey)=>void}){
  const active=state.players.find(player=>player.user_id===draft.active_player_id);
  const orderedTeams=[...draft.teams].sort((a,b)=>Number(b.user_id===state.user_id)-Number(a.user_id===state.user_id));
  return <section className="panel history">
    <div className="history-head"><div><div className="eyebrow">✨ Anime OP · répartition par stats</div><h2 className="section-title">Tour {draft.pick_no}/16</h2></div><span className="pill">Sans timer · doublons permis</span></div>
    {draft.phase==="finished"?<p className="notice"><b>Partie terminée !</b> Les huit statistiques sont remplies pour les deux joueurs.</p>:<>
      {draft.current_character&&<div className="pokemon-card" style={{margin:"14px 0",textAlign:"center"}}><p className="eyebrow">Personnage tiré pour {active?.nickname??"le joueur actif"}</p><CharacterPortrait universe="anime" name={draft.current_character.name} searchName={draft.current_character.search_name} label={draft.current_character.name}/><h2 className="pokemon-name">{draft.current_character.name}</h2></div>}
      {!draft.is_active_player?<p className="notice">C’est au tour de {active?.nickname??"l’adversaire"} de placer ce personnage.</p>:<p className="notice">À vous de choisir la statistique dans laquelle placer ce personnage.</p>}
      {draft.is_active_player&&<div className="columns" style={{marginTop:12}}>{ANIME_STATS.map(stat=>{
        const alreadyFilled=draft.teams.find(team=>team.user_id===draft.active_player_id)?.stats[stat.key]?.length??0;
        return <button key={stat.key} className={alreadyFilled?"btn secondary":"btn primary"} disabled={loading||Boolean(alreadyFilled)} onClick={()=>onChoose(stat.key)}>{stat.label}{alreadyFilled?" · rempli":""}</button>;
      })}</div>}
    </>}
    <div className="columns" style={{marginTop:18}}>{orderedTeams.map(team=>{
      const filled=ANIME_STATS.filter(stat=>team.stats[stat.key]?.length).length;
      return <article className="option" key={team.user_id}>
        <div className="history-head"><h3 className="section-title">Équipe de {team.nickname}{team.user_id===state.user_id?" (vous)":""}</h3><span className="pill">{filled}/8 stats</span></div>
        <div className="collection">{ANIME_STATS.map(stat=>{
          const characters=team.stats[stat.key]??[];
          return <div className="owned" key={`${team.user_id}-${stat.key}`}><b>{stat.label}</b>{characters.length?characters.map((character,index)=><div key={`${character.id}-${index}`}><CharacterPortrait universe="anime" name={character.name} searchName={character.search_name} label={character.name}/><p>{character.name}</p></div>):<p className="hint">À remplir</p>}</div>;
        })}</div>
      </article>;
    })}</div>
  </section>;
}

function OnePieceGuessGame({state,game,loading,onGuess}:{state:RoomState;game:NonNullable<RoomState["one_piece_guess"]>;loading:boolean;onGuess:(characterId:string)=>void}){
  const [guessName,setGuessName]=useState("");
  const [opponentNotice,setOpponentNotice]=useState("");
  const seenWrongGuessCount=useRef(game.wrong_guess_count);
  const listId=`one-piece-guess-options-${state.room.id}`;
  const selectedCharacter=game.characters.find(character=>character.name===guessName);
  const revealed=game.revealed_characters??[];
  useEffect(()=>{
    if(game.wrong_guess_count>seenWrongGuessCount.current){
      seenWrongGuessCount.current=game.wrong_guess_count;
      if(game.last_wrong_guess_by!==state.user_id)setOpponentNotice(`${game.last_wrong_guesser_name??"Ton adversaire"} vient de faire un faux guess.`);
    }
  },[game.wrong_guess_count,game.last_wrong_guess_by,game.last_wrong_guesser_name,state.user_id]);
  useEffect(()=>{if(!opponentNotice)return;const timeout=window.setTimeout(()=>setOpponentNotice(""),4500);return()=>window.clearTimeout(timeout);},[opponentNotice]);
  return <section className="panel history">
    <div className="history-head"><div><div className="eyebrow">🏴‍☠️ Guess One Piece</div><h2 className="section-title">Devine le personnage adverse</h2></div><span className="pill">Sans timer</span></div>
    {game.phase==="finished"?<>
      <p className="notice"><b>{game.winner_name??"Un joueur"} a trouvé le personnage adverse !</b> La partie est terminée.</p>
      <div className="columns">{revealed.map((character,index)=><article className="option" key={`${character.id}-${index}`}><h3 className="section-title">Personnage de {state.players[index]?.nickname??`Joueur ${index+1}`}</h3><CharacterPortrait universe="one_piece" name={character.search_name??character.name} label={character.name}/><p style={{textAlign:"center",fontWeight:800}}>{character.name}</p></article>)}</div>
    </>:<>
      <div className="pokemon-card" style={{margin:"14px 0",textAlign:"center"}}>
        <p className="eyebrow">Ton personnage · à décrire à voix haute</p>
        <CharacterPortrait universe="one_piece" name={game.my_character.search_name??game.my_character.name} label={game.my_character.name}/>
        <h2 className="pokemon-name">{game.my_character.name}</h2>
      </div>
      <p className="notice">Échangez des indices à l’oral. Saisis le nom du personnage de l’adversaire ; le premier à trouver gagne. Une mauvaise réponse ne met pas fin à la partie.</p>
      {opponentNotice&&<p className="notice" role="alert">{opponentNotice}</p>}
      <div className="option">
        <label className="field-label" htmlFor={`${listId}-input`}>Quel est le personnage de l’adversaire ?</label>
        <input className="input" id={`${listId}-input`} list={listId} value={guessName} autoComplete="off" placeholder="Écris un nom, ex. G…" onChange={event=>setGuessName(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&selectedCharacter&&!loading)onGuess(selectedCharacter.id);}}/>
        <datalist id={listId}>{game.characters.map(character=><option key={character.id} value={character.name}/>)}</datalist>
        <button className="btn primary wide" style={{marginTop:12}} disabled={loading||!selectedCharacter} onClick={()=>selectedCharacter&&onGuess(selectedCharacter.id)}>Tester</button>
      </div>
    </>}
  </section>;
}

function CharacterDraftGame({state,draft,now,loading,universe,onDraw,onDecide}:{state:RoomState;draft:NonNullable<RoomState["one_piece"]>;now:number;loading:boolean;universe:"one_piece"|"demon_slayer"|"dragon_ball"|"jujutsu_kaisen"|"bleach";onDraw:()=>void;onDecide:(accept:boolean)=>void}){
  const drawer=state.players.find(p=>p.user_id===draft.drawer_user_id);
  const decider=state.players.find(p=>p.user_id===draft.decision_user_id);
  const target=state.players.find(p=>p.user_id===draft.autopick_user_id);
  const seconds=draft.autopick_at?Math.max(0,Math.ceil((new Date(draft.autopick_at).getTime()-now)/1000)):0;
  const gameName=universe==="one_piece"?"One Piece":universe==="demon_slayer"?"Demon Slayer":universe==="dragon_ball"?"Dragon Ball":universe==="jujutsu_kaisen"?"Jujutsu Kaisen":"Bleach";
  const gameIcon=universe==="one_piece"?"🏴‍☠️":universe==="demon_slayer"?"⚔️":universe==="dragon_ball"?"🐉":universe==="jujutsu_kaisen"?"👊":"⚔️";
  return <section className="panel history">
    <div className="history-head"><div><div className="eyebrow">{gameIcon} {gameName} Draft</div><h2 className="section-title">Composez vos équipes</h2></div><span className="pill">Sans timer de décision</span></div>
    {draft.phase==="draw"&&<div className="notice">{draft.is_drawer?<><b>C’est à vous de tirer un personnage.</b> Vous seul verrez son nom et son image. Donnez un indice à voix haute à {decider?.nickname??"l’autre joueur"}.</>:<><b>{drawer?.nickname??"L’autre joueur"} tire un personnage.</b> Il vous donnera un indice à l’oral, puis vous déciderez de le prendre ou de le refuser.</>}</div>}
    {draft.phase==="offering"&&<div className="notice">{draft.is_drawer&&draft.current_character?<><b>Votre personnage secret : {draft.current_character.name||draft.current_character.search_name||"Nom indisponible"}</b><CharacterPortrait universe={universe} name={draft.current_character.search_name??draft.current_character.name} label={draft.current_character.name||draft.current_character.search_name||"Personnage"}/><p style={{display:"block",textAlign:"center",fontSize:22,fontWeight:900,color:"#fff",margin:"8px 0 12px"}}>{draft.current_character.name||draft.current_character.search_name||"Nom du personnage indisponible"}</p><p>Donnez un indice à voix haute sans montrer l’écran. {decider?.nickname??"L’autre joueur"} choisit maintenant.</p></>:<><b>Indice oral de {drawer?.nickname??"l’autre joueur"}.</b><p>Vous ne voyez pas encore le personnage. Après l’indice, choisissez si vous voulez l’ajouter à votre équipe.</p></>}</div>}
    {draft.phase==="autopick"&&<p className="notice"><b>Un équipage est complet.</b> Les personnages restants vont dans l’équipe de {target?.nickname??"l’autre joueur"} dans {seconds} seconde{seconds>1?"s":""}, sans choix.</p>}
    {draft.phase==="finished"&&<p className="notice"><b>Draft terminé !</b> Les deux équipages sont prêts.</p>}
    <div className="columns" style={{marginTop:14}}>
      {draft.teams.map(team=><article className="option" key={team.user_id}><div className="history-head"><h3 className="section-title">{team.nickname}{team.user_id===state.user_id?" (vous)":""}</h3><span className="pill">{team.characters.length}/5</span></div>{team.characters.length?<div className="collection">{team.characters.map(character=><div className="owned" key={character.id}><CharacterPortrait universe={universe} name={character.search_name??character.name} label={character.name}/><p>{character.name}</p></div>)}</div>:<p className="hint">Aucun personnage pour le moment.</p>}</article>)}
    </div>
    {draft.phase==="draw"&&draft.is_drawer&&<button className="btn primary wide" disabled={loading} onClick={onDraw}>Tirer un personnage</button>}
    {draft.phase==="offering"&&draft.is_decision_player&&<div className="columns" style={{marginTop:14}}><button className="btn primary" disabled={loading} onClick={()=>onDecide(true)}>Je le prends</button><button className="btn secondary" disabled={loading} onClick={()=>onDecide(false)}>Je le refuse</button></div>}
    <div style={{marginTop:20}}><h3 className="section-title">Personnages déjà tirés</h3>{draft.history.length?<div className="collection">{draft.history.map(item=><div className="owned" key={item.turn_no}><CharacterPortrait universe={universe} name={item.search_name??item.name} label={item.name}/><p>{item.name}</p><small>{item.accepted?`Équipe de ${state.players.find(p=>p.user_id===item.owner_id)?.nickname??"un joueur"}`:`Refusé · rejoint l’équipe de ${state.players.find(p=>p.user_id===item.drawer_user_id)?.nickname??"l’autre joueur"}`}</small></div>)}</div>:<p className="hint">Les personnages apparaîtront ici après la décision.</p>}</div>
  </section>;
}

function CharacterPortrait({universe,name,label,searchName}:{universe:"one_piece"|"anime"|"demon_slayer"|"dragon_ball"|"jujutsu_kaisen"|"bleach";name:string;label:string;searchName?:string}){
  const route=universe==="anime"?"anime-character-image":universe==="one_piece"?"one-piece-image":universe==="demon_slayer"?"demon-slayer-image":universe==="dragon_ball"?"dragon-ball-image":universe==="jujutsu_kaisen"?"jujutsu-kaisen-image":"bleach-image";
  const query=`name=${encodeURIComponent(name)}${universe==="anime"&&searchName?`&series=${encodeURIComponent(searchName)}`:""}`;
  const url=`/api/${route}?${query}`;
  const [portrait,setPortrait]=useState<{url:string;images:string[];index:number}>(()=>({url,images:portraitImageCache.get(url)??[],index:0}));
  useEffect(()=>{
    let cancelled=false;
    const cachedImages=portraitImageCache.get(url)??[];
    setPortrait({url,images:cachedImages,index:0});
    fetchPortraitData(url,universe==="anime"||universe==="one_piece").then(data=>{
      if(cancelled)return;
      const candidates:string[]=[];
      if(Array.isArray(data?.image_urls)){for(const value of data.image_urls){if(typeof value==="string")candidates.push(value);}}
      if(typeof data?.image_url==="string")candidates.unshift(data.image_url);
      const uniqueCandidates:string[]=candidates.filter((value,index)=>candidates.indexOf(value)===index);
      portraitImageCache.set(url,uniqueCandidates);
      setPortrait({url,images:uniqueCandidates,index:0});
    }).catch(()=>{});
    return()=>{cancelled=true;};
  },[url,universe]);
  const image=portrait.url===url?portrait.images[portrait.index]:undefined;
  return image?<img src={image} alt={label} loading="eager" decoding="async" referrerPolicy="no-referrer" onError={()=>setPortrait(current=>current.url===url?{...current,index:current.index+1}:current)} style={{display:"block",width:"100%",height:170,objectFit:"contain",margin:"8px auto"}}/>:<div role="img" aria-label={label} style={{display:"grid",placeItems:"center",height:170,fontSize:48}}>{universe==="anime"?"✨":universe==="one_piece"?"🏴‍☠️":universe==="demon_slayer"?"⚔️":universe==="dragon_ball"?"🐉":universe==="jujutsu_kaisen"?"👊":"⚔️"}</div>;
}

