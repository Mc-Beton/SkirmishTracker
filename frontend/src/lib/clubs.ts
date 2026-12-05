// Players' teams ("Drużyny"): a player founds a team and owns it; others join by its link, by the owner's invitation
// or by asking (the owner accepts). Not the teams of a team tournament (lib/tournaments.ts).

export type ClubPerson = { id: string; name: string; since: string };
export type ClubListed = { id: string; name: string; owner: string; members: number };
/** A row of the list of teams. `id` and `owner` are null for a name typed in by hand that nobody has founded yet. */
export type TeamRow = { position: number; id: string | null; name: string; owner: string | null; members: number; rated: number; elo: number | null; games: number };
export type ClubView = {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  members: ClubPerson[];
  you: "OWNER" | "MEMBER" | "INVITED" | "REQUESTED" | "NONE";
  /** For the owner: players they invited and players who asked to join. */
  invitations: ClubPerson[];
  requests: ClubPerson[];
  hasLink: boolean;
};
/** The player's own team, the teams that invited them and the teams they asked to join. */
export type MyClubs = { club: ClubView | null; invitations: ClubListed[]; requests: ClubListed[] };
