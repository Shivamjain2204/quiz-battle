// Avatars a player can pick. Keep in sync with the list inside join_game() in schema.sql
export const AVATARS = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐵', '🐙', '🦄', '🐧', '🐨', '🐻', '🐰', '🦉', '🐲', '🤖', '👻']

export function randomAvatar() {
  return AVATARS[Math.floor(Math.random() * AVATARS.length)]
}

// Emoji reactions players can send to the host's screen
export const REACTIONS = ['😂', '🔥', '😱', '👏', '❤️', '🤯']
