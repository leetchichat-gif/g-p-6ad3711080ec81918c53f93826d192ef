export type Player = { user_id: string; nickname: string; ready: boolean; online: boolean; seat: number; budget: number };
export type Pokemon = { id: string; name: string; display_name: string; showdown_name: string; form: string; types: string[]; sprite: string; national_dex: number };
export type PublicBid = { id: string; user_id: string; nickname: string; amount: number; created_at: string };
export type OnePieceCharacter = { id: string; name: string; search_name?: string };
export type OnePieceDraftState = {
  phase: "draw" | "offering" | "autopick" | "finished";
  turn_no: number;
  drawer_user_id: string;
  decision_user_id: string;
  is_drawer: boolean;
  is_decision_player: boolean;
  autopick_user_id: string | null;
  autopick_at: string | null;
  current_character: OnePieceCharacter | null;
  teams: Array<{ user_id: string; nickname: string; characters: OnePieceCharacter[] }>;
  history: Array<{ turn_no: number; id: string; name: string; search_name?: string; drawer_user_id: string; decision_user_id: string; accepted: boolean; owner_id: string | null }>;
};
export type OnePieceAuctionState = {
  phase: "bidding" | "autopick" | "finished";
  auction_no: number;
  opener_user_id: string;
  current_turn_user_id: string | null;
  high_bidder_id: string | null;
  current_bid: number;
  autopick_user_id: string | null;
  autopick_at: string | null;
  is_current_turn: boolean;
  current_character: OnePieceCharacter | null;
  teams: Array<{ user_id: string; nickname: string; budget: number; characters: Array<OnePieceCharacter & { price: number }> }>;
  history: Array<{ auction_no: number; id: string; name: string; search_name?: string; owner_id: string; owner_name: string; price: number }>;
  bids: Array<{ id: string; user_id: string; nickname: string; amount: number; created_at: string }>;
};
export type AnimeAuctionState = OnePieceAuctionState;
export type OnePieceStatKey = "strength" | "speed" | "iq" | "resistance" | "devil_fruit" | "race" | "haki" | "weapon";
export type OnePieceStatsState = {
  phase: "pick" | "finished";
  pick_no: number;
  active_player_id: string;
  forced_player_id: string | null;
  current_character: OnePieceCharacter | null;
  is_active_player: boolean;
  is_forced_player: boolean;
  teams: Array<{
    user_id: string;
    nickname: string;
    stats: Record<OnePieceStatKey, OnePieceCharacter[]>;
  }>;
  history: Array<{ pick_no: number; id: string; name: string; search_name?: string; owner_id: string; stat_key: OnePieceStatKey; forced: boolean }>;
};
export type OnePieceGuessState = {
  phase: "guess" | "finished";
  my_character: OnePieceCharacter;
  characters: OnePieceCharacter[];
  winner_id: string | null;
  winner_name: string | null;
  revealed_characters: OnePieceCharacter[] | null;
  wrong_guess_count: number;
  last_wrong_guess_by: string | null;
  last_wrong_guesser_name: string | null;
};
export type AnimeStatKey = "strength" | "speed" | "iq" | "battle_iq" | "ability" | "durability" | "weapon" | "ally";
export type AnimeStatsState = {
  phase: "pick" | "finished";
  pick_no: number;
  active_player_id: string;
  current_character: OnePieceCharacter | null;
  is_active_player: boolean;
  teams: Array<{
    user_id: string;
    nickname: string;
    stats: Record<AnimeStatKey, OnePieceCharacter[]>;
  }>;
  history: Array<{ pick_no: number; id: string; name: string; search_name?: string; owner_id: string; stat_key: AnimeStatKey }>;
};
export type RoomState = {
  room: { id: string; code: string; status: "waiting" | "active" | "finished" | "abandoned"; mode: "turn_based" | "blind" | "clue_roulette" | "one_piece_draft" | "one_piece_auction" | "one_piece_stats" | "one_piece_guess" | "anime_auction" | "anime_stats" | "demon_slayer_draft" | "dragon_ball_draft" | "jujutsu_kaisen_draft" | "bleach_draft"; round_no: number; round_total: number; opens_at: string | null; deadline_at: string | null; admin_round: boolean; current_turn_user_id: string | null; current_price: number; current_pokemon: Pokemon | null; starter_user_id: string | null; clue: { number: 1 | 2 | 3 | 4 | 5 | 6; label: string; value?: string | number | string[] | null; unit?: string; weight_kg?: number | null; types?: string[] } | null; result: { winner_id: string | null; price: number } | null };
  players: Player[]; bids: PublicBid[]; user_id: string; collection: Array<{pokemon:Pokemon; owner_id:string; owner_name:string; price:number}>;
  one_piece?: OnePieceDraftState | null;
  one_piece_auction?: OnePieceAuctionState | null;
  anime_auction?: AnimeAuctionState | null;
  one_piece_stats?: OnePieceStatsState | null;
  one_piece_guess?: OnePieceGuessState | null;
  anime_stats?: AnimeStatsState | null;
  demon_slayer?: OnePieceDraftState | null;
  dragon_ball?: OnePieceDraftState | null;
  jujutsu_kaisen?: OnePieceDraftState | null;
  bleach?: OnePieceDraftState | null;
};
