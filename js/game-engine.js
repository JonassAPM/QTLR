/**
 * Motor del Juego - ¿Quién sale vivo del bar?
 * Máquina de estados sincronizada en tiempo real con Cloud Firestore y transacciones.
 */

import {
  auth,
  db,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  runTransaction
} from './firebase-config.js';
import {
  createDefaultDeck,
  CHARACTERS,
  CATEGORY_IDS,
  STANCE_IDS,
  STORY_ROLE_IDS,
  STORY_PROMPTS,
  SHIP_DILEMMAS,
  SHIP_SECRETS,
  DIGNITY_QUESTIONS,
  BOMB_SITUATIONS
} from './default-deck.js';
import { Security } from './security.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

export function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickDistinctPermutation(items, players, playerOrder, historyKey) {
  const validPermutations = [
    [items[0], items[1], items[2]],
    [items[0], items[2], items[1]],
    [items[1], items[0], items[2]],
    [items[1], items[2], items[0]],
    [items[2], items[0], items[1]],
    [items[2], items[1], items[0]]
  ];

  const shuffledPerms = shuffleArray(validPermutations);

  // Priorizar que ningún jugador repita el valor de la ronda anterior
  const allChanged = shuffledPerms.find((perm) =>
    playerOrder.every((uid, idx) => {
      const history = players[uid]?.[historyKey] || [];
      if (history.length === 0) return true;
      return history[history.length - 1] !== perm[idx];
    })
  );
  if (allChanged) return allChanged;

  // Respaldo: evitar 3 seguidas iguales
  const noStreak = shuffledPerms.find((perm) =>
    playerOrder.every((uid, idx) => {
      const history = players[uid]?.[historyKey] || [];
      if (history.length < 2) return true;
      return !(
        history[history.length - 1] === perm[idx] &&
        history[history.length - 2] === perm[idx]
      );
    })
  );
  return noStreak || shuffledPerms[0];
}

/**
 * Asigna a los 3 jugadores:
 * - 3 clasificaciones distintas (cambiando respecto a la ronda anterior).
 * - 1 personaje aleatorio de cada clasificación (evitando repetir recientes).
 * - 3 roles de debate distintos: favor, contra, imparcial (cambiando respecto a la ronda anterior).
 */
export function assignRoundIdentities(players, playerOrder) {
  const assignedCategories = pickDistinctPermutation(
    CATEGORY_IDS,
    players,
    playerOrder,
    'categoryHistory'
  );
  const assignedStances = pickDistinctPermutation(
    STANCE_IDS,
    players,
    playerOrder,
    'stanceHistory'
  );

  const allCharacters = Object.values(CHARACTERS);
  const assignedRoles = playerOrder.map((uid, idx) => {
    const category = assignedCategories[idx];
    const pool = allCharacters.filter((c) => c.category === category);
    const history = players[uid]?.roleHistory || [];
    const freshPool = pool.filter((c) => !history.includes(c.id));
    const candidates = freshPool.length > 0 ? freshPool : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    return chosen.id;
  });

  return { assignedCategories, assignedRoles, assignedStances };
}

export function buildDerangementMap(order) {
  const shift = Math.random() < 0.5 ? 1 : 2;
  const map = {};
  order.forEach((uid, idx) => {
    map[uid] = order[(idx + shift) % order.length];
  });
  return map;
}

export function normalizeCompleteRounds(rawRounds, maxRounds = 80) {
  const maxMult = Math.max(3, Math.floor(maxRounds / 3) * 3);
  const parsed = Math.max(3, Math.floor(Number(rawRounds) || 3));
  const rounded = Math.ceil(parsed / 3) * 3;
  return Math.min(maxMult, rounded);
}

export function assignStoryRoles(players, playerOrder, nextRound = 1) {
  const cyclePos = (Math.max(1, nextRound) - 1) % 3;
  const perms = [
    [STORY_ROLE_IDS[0], STORY_ROLE_IDS[1], STORY_ROLE_IDS[2]],
    [STORY_ROLE_IDS[0], STORY_ROLE_IDS[2], STORY_ROLE_IDS[1]],
    [STORY_ROLE_IDS[1], STORY_ROLE_IDS[0], STORY_ROLE_IDS[2]],
    [STORY_ROLE_IDS[1], STORY_ROLE_IDS[2], STORY_ROLE_IDS[0]],
    [STORY_ROLE_IDS[2], STORY_ROLE_IDS[0], STORY_ROLE_IDS[1]],
    [STORY_ROLE_IDS[2], STORY_ROLE_IDS[1], STORY_ROLE_IDS[0]]
  ];
  const shuffled = shuffleArray(perms);
  if (cyclePos === 0) return shuffled[0];

  const valid = shuffled.find((perm) =>
    playerOrder.every((uid, idx) => {
      const usedInCycle = (players[uid]?.storyRoleHistory || []).slice(-cyclePos);
      return !usedInCycle.includes(perm[idx]);
    })
  );
  return valid || shuffled[0];
}

export const GameEngine = {
  unsubscribeRoom: null,

  getCurrentUid() {
    return auth.currentUser?.uid || null;
  },

  async createRoom(rawPlayerName) {
    Security.assertRateLimit('createRoom', 1500);
    const uid = this.getCurrentUid();
    if (!uid) throw new Error('Sesión no autenticada.');

    const nameCheck = Security.validatePlayerName(rawPlayerName);
    if (!nameCheck.valid) throw new Error(nameCheck.error);

    let roomId = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const snap = await getDoc(doc(db, 'rooms', roomId));
      if (!snap.exists()) break;
      roomId = generateRoomCode();
    }

    const now = Date.now();
    const roomData = {
      roomId,
      hostUid: uid,
      allowSpectators: false,
      gameMode: 'classic',
      status: 'waiting',
      phase: 'waiting',
      round: 0,
      totalRounds: 10,
      debateDuration: 60,
      phaseEndsAt: null,
      createdAt: now,
      players: {
        [uid]: {
          uid,
          name: nameCheck.value,
          score: 0,
          roleId: null,
          categoryId: null,
          stanceId: null,
          roleHistory: [],
          categoryHistory: [],
          stanceHistory: [],
          connected: true,
          joinedAt: now
        }
      },
      spectators: {},
      playerOrder: [uid],
      currentPremise: null,
      storyOrder: [],
      storyTurnIdx: 0,
      usedStoryPrompts: [],
      introDismissed: {},
      answers: {},
      votes: {},
      lastRoundWinner: null,
      lastRoundVotes: {},
      accusation: null,
      lastAccusationResult: null,
      deck: createDefaultDeck()
    };

    await setDoc(doc(db, 'rooms', roomId), roomData);
    return roomId;
  },

  async joinRoom(rawRoomCode, rawPlayerName) {
    Security.assertRateLimit('joinRoom', 1000);
    const uid = this.getCurrentUid();
    if (!uid) throw new Error('Sesión no autenticada.');

    const nameCheck = Security.validatePlayerName(rawPlayerName);
    if (!nameCheck.valid) throw new Error(nameCheck.error);

    const codeCheck = Security.validateRoomCode(rawRoomCode);
    if (!codeCheck.valid) throw new Error(codeCheck.error);

    const roomId = codeCheck.value;
    const roomRef = doc(db, 'rooms', roomId);

    let joinedAsVoter = false;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('No existe ninguna sala con ese código.');
      }

      const data = snap.data();
      const players = { ...(data.players || {}) };
      const spectators = { ...(data.spectators || {}) };
      const playerOrder = [...(data.playerOrder || [])];

      if (players[uid]) {
        players[uid] = {
          ...players[uid],
          name: nameCheck.value,
          connected: true
        };
        tx.update(roomRef, { players });
        return;
      }

      if (spectators[uid]) {
        spectators[uid] = {
          ...spectators[uid],
          name: nameCheck.value,
          connected: true
        };
        joinedAsVoter = true;
        tx.update(roomRef, { spectators });
        return;
      }

      if (data.status === 'gameover') {
        throw new Error('La partida en esta sala ya terminó.');
      }

      if (data.status === 'waiting' && Object.keys(players).length < 3) {
        players[uid] = {
          uid,
          name: nameCheck.value,
          score: 0,
          roleId: null,
          categoryId: null,
          stanceId: null,
          roleHistory: [],
          categoryHistory: [],
          stanceHistory: [],
          connected: true,
          joinedAt: Date.now()
        };
        playerOrder.push(uid);

        tx.update(roomRef, { players, playerOrder });
        return;
      }

      // Si los 3 cupos ya están llenos o la partida ya inició, entra como votante si está permitido
      if (data.allowSpectators) {
        if (Object.keys(spectators).length >= 20) {
          throw new Error('Se alcanzó el límite de votantes en esta sala.');
        }
        spectators[uid] = {
          uid,
          name: nameCheck.value,
          connected: true,
          joinedAt: Date.now()
        };
        joinedAsVoter = true;
        tx.update(roomRef, { spectators });
        return;
      }

      if (data.status !== 'waiting') {
        throw new Error('La partida en esta sala ya comenzó.');
      }

      throw new Error('La mesa ya está llena (3/3).');
    });

    return { roomId, asVoter: joinedAsVoter };
  },

  async leaveRoom(roomId) {
    const uid = this.getCurrentUid();
    if (!uid || !roomId) return;

    const roomRef = doc(db, 'rooms', roomId);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;

    const data = snap.data();
    if (data.hostUid === uid) {
      await deleteDoc(roomRef);
      return;
    }

    await runTransaction(db, async (tx) => {
      const freshSnap = await tx.get(roomRef);
      if (!freshSnap.exists()) return;
      const fresh = freshSnap.data();
      const players = { ...(fresh.players || {}) };
      delete players[uid];
      const spectators = { ...(fresh.spectators || {}) };
      delete spectators[uid];
      const playerOrder = (fresh.playerOrder || []).filter((id) => id !== uid);
      tx.update(roomRef, { players, spectators, playerOrder });
    });
  },

  async kickParticipant(roomId, targetUid) {
    const uid = this.getCurrentUid();
    if (!uid || !roomId || !targetUid || targetUid === uid) return;

    const roomRef = doc(db, 'rooms', roomId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();

      if (data.hostUid !== uid) {
        throw new Error('Solo el anfitrión puede eliminar participantes.');
      }

      const players = { ...(data.players || {}) };
      delete players[targetUid];
      const spectators = { ...(data.spectators || {}) };
      delete spectators[targetUid];
      const playerOrder = (data.playerOrder || []).filter((id) => id !== targetUid);

      tx.update(roomRef, { players, spectators, playerOrder });
    });
  },

  subscribeToRoom(roomId, onUpdate, onDeleted, onError) {
    if (this.unsubscribeRoom) {
      this.unsubscribeRoom();
      this.unsubscribeRoom = null;
    }

    const roomRef = doc(db, 'rooms', roomId);
    this.unsubscribeRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          onDeleted();
          return;
        }
        onUpdate(snap.data());
      },
      (err) => {
        onError(err);
      }
    );
  },

  stopListening() {
    if (this.unsubscribeRoom) {
      this.unsubscribeRoom();
      this.unsubscribeRoom = null;
    }
  },

  async updateSettings(roomId, totalRounds, debateDuration, allowSpectators, gameMode = 'classic') {
    const uid = this.getCurrentUid();
    if (!uid) throw new Error('Sesión no autenticada.');

    const safeDuration = 60;
    const allowedModes = ['classic', 'quick', 'complete', 'ship', 'dignity', 'bomb'];
    const safeMode = allowedModes.includes(gameMode) ? gameMode : 'classic';

    const roomRef = doc(db, 'rooms', roomId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();
      if (data.hostUid !== uid) {
        throw new Error('Solo el anfitrión puede cambiar la configuración.');
      }
      const maxRounds = Math.max(1, (data.deck?.length) || 86);
      const clampedRounds =
        safeMode === 'complete'
          ? normalizeCompleteRounds(totalRounds, maxRounds)
          : Math.max(1, Math.min(maxRounds, Math.floor(Number(totalRounds) || 10)));
      tx.update(roomRef, {
        totalRounds: clampedRounds,
        debateDuration: safeDuration,
        allowSpectators: Boolean(allowSpectators),
        gameMode: safeMode
      });
    });
  },

  buildRoundStartPatch(data, playerOrder) {
    if (data.gameMode === 'complete') {
      let usedPrompts = [...(data.usedStoryPrompts || [])];
      let available = STORY_PROMPTS.filter((p) => !usedPrompts.includes(p));
      if (available.length === 0) {
        usedPrompts = [];
        available = STORY_PROMPTS;
      }
      const chosenPrompt =
        available[Math.floor(Math.random() * available.length)];
      usedPrompts.push(chosenPrompt);

      const nextRound = (data.round || 0) + 1;
      const assignedStoryRoles = assignStoryRoles(data.players, playerOrder, nextRound);
      const updatedPlayers = { ...data.players };
      const roleToUid = {};
      playerOrder.forEach((pUid, idx) => {
        const sRole = assignedStoryRoles[idx];
        roleToUid[sRole] = pUid;
        const prevStoryHist = updatedPlayers[pUid].storyRoleHistory || [];
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: sRole,
          storyRoleHistory: [...prevStoryHist.slice(-5), sRole]
        };
      });

      const storyOrder = STORY_ROLE_IDS.map((r) => roleToUid[r]).filter(Boolean);

      return {
        status: 'playing',
        phase: 'dealing',
        round: (data.round || 0) + 1,
        phaseEndsAt: Date.now() + 4000,
        players: updatedPlayers,
        currentPremise: { id: `story_${Date.now()}`, text: chosenPrompt },
        storyOrder,
        storyTurnIdx: 0,
        usedStoryPrompts: usedPrompts,
        introDismissed: {},
        answers: {},
        votes: {},
        lastRoundWinner: null,
        lastRoundVotes: {},
        accusation: null
      };
    }

    if (data.gameMode === 'ship') {
      let usedDilemmas = [...(data.usedShipDilemmas || [])];
      let availDilemmas = SHIP_DILEMMAS.filter((d) => !usedDilemmas.includes(d));
      if (availDilemmas.length === 0) {
        usedDilemmas = [];
        availDilemmas = SHIP_DILEMMAS;
      }
      const chosenDilemma =
        availDilemmas[Math.floor(Math.random() * availDilemmas.length)];
      usedDilemmas.push(chosenDilemma);

      let usedSecrets = [...(data.usedShipSecrets || [])];
      let availSecrets = SHIP_SECRETS.filter((s) => !usedSecrets.includes(s));
      if (availSecrets.length < playerOrder.length) {
        usedSecrets = [];
        availSecrets = [...SHIP_SECRETS];
      }
      const shuffledSecrets = shuffleArray(availSecrets);
      const updatedPlayers = { ...data.players };
      playerOrder.forEach((pUid, idx) => {
        const secret = shuffledSecrets[idx];
        usedSecrets.push(secret);
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: null,
          shipSecret: secret
        };
      });

      return {
        status: 'playing',
        phase: 'dealing',
        round: (data.round || 0) + 1,
        phaseEndsAt: Date.now() + 2500,
        players: updatedPlayers,
        currentPremise: { id: `ship_${Date.now()}`, text: chosenDilemma },
        usedShipDilemmas: usedDilemmas,
        usedShipSecrets: usedSecrets,
        shipSecretsReady: {},
        introDismissed: {},
        answers: {},
        votes: {},
        lastRoundWinner: null,
        lastRoundSacrificed: null,
        lastRoundVotes: {},
        accusation: null
      };
    }

    if (data.gameMode === 'dignity') {
      let usedDignity = [...(data.usedDignityQuestions || [])];
      let availDignity = DIGNITY_QUESTIONS.filter((q) => !usedDignity.includes(q));
      if (availDignity.length === 0) {
        usedDignity = [];
        availDignity = DIGNITY_QUESTIONS;
      }
      const chosenQ =
        availDignity[Math.floor(Math.random() * availDignity.length)];
      usedDignity.push(chosenQ);

      const updatedPlayers = { ...data.players };
      playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: null,
          shipSecret: null
        };
      });

      return {
        status: 'playing',
        phase: 'dealing',
        round: (data.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `dignity_${Date.now()}`, text: chosenQ },
        usedDignityQuestions: usedDignity,
        introDismissed: {},
        answers: {},
        votes: {},
        lastRoundWinner: null,
        lastRoundYesUids: [],
        lastRoundVotes: {},
        accusation: null
      };
    }

    if (data.gameMode === 'bomb') {
      let usedBomb = [...(data.usedBombSituations || [])];
      let availBomb = BOMB_SITUATIONS.filter((s) => !usedBomb.includes(s));
      if (availBomb.length === 0) {
        usedBomb = [];
        availBomb = BOMB_SITUATIONS;
      }
      const chosenSit = availBomb[Math.floor(Math.random() * availBomb.length)];
      usedBomb.push(chosenSit);

      const updatedPlayers = { ...data.players };
      playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: null,
          shipSecret: null
        };
      });

      return {
        status: 'playing',
        phase: 'dealing',
        round: (data.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `bomb_${Date.now()}`, text: chosenSit },
        usedBombSituations: usedBomb,
        bombAssigned: {},
        introDismissed: {},
        answers: {},
        votes: {},
        lastRoundWinner: null,
        lastRoundVotes: {},
        accusation: null
      };
    }

    let deck = [...(data.deck || [])];
    if (deck.length < Security.MIN_CARDS) {
      throw new Error(`Se necesitan al menos ${Security.MIN_CARDS} cartas en el mazo.`);
    }

    let unused = deck.filter((c) => !c.used);
    if (unused.length === 0) {
      deck = deck.map((c) => ({ ...c, used: false }));
      unused = deck;
    }

    const chosenCard = unused[Math.floor(Math.random() * unused.length)];
    const updatedDeck = deck.map((c) =>
      c.id === chosenCard.id ? { ...c, used: true } : c
    );

    const isQuick = data.gameMode === 'quick';
    const updatedPlayers = { ...data.players };
    if (isQuick) {
      playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null
        };
      });
    } else {
      const { assignedCategories, assignedRoles, assignedStances } = assignRoundIdentities(
        data.players,
        playerOrder
      );
      playerOrder.forEach((pUid, idx) => {
        const prevRoleHistory = updatedPlayers[pUid].roleHistory || [];
        const prevCatHistory = updatedPlayers[pUid].categoryHistory || [];
        const prevStanceHistory = updatedPlayers[pUid].stanceHistory || [];
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: assignedRoles[idx],
          categoryId: assignedCategories[idx],
          stanceId: assignedStances[idx],
          roleHistory: [...prevRoleHistory.slice(-5), assignedRoles[idx]],
          categoryHistory: [...prevCatHistory.slice(-4), assignedCategories[idx]],
          stanceHistory: [...prevStanceHistory.slice(-4), assignedStances[idx]]
        };
      });
    }

    return {
      status: 'playing',
      phase: 'dealing',
      round: (data.round || 0) + 1,
      phaseEndsAt: Date.now() + 4000,
      players: updatedPlayers,
      currentPremise: { id: chosenCard.id, text: chosenCard.text },
      introDismissed: {},
      answers: {},
      votes: {},
      lastRoundWinner: null,
      lastRoundVotes: {},
      accusation: null,
      deck: updatedDeck
    };
  },

  async startRound(roomId) {
    const uid = this.getCurrentUid();
    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();

      if (data.hostUid !== uid) {
        throw new Error('Solo el anfitrión puede iniciar la ronda.');
      }

      const playerOrder = data.playerOrder || [];
      if (playerOrder.length !== 3) {
        throw new Error('Se necesitan exactamente 3 jugadores para abrir el bar.');
      }

      if ((data.round || 0) === 0 && data.phase === 'waiting') {
        tx.update(roomRef, {
          status: 'playing',
          phase: 'intro',
          introDismissed: {},
          phaseEndsAt: null
        });
        return;
      }

      tx.update(roomRef, this.buildRoundStartPatch(data, playerOrder));
    });
  },

  async dismissModeIntro(roomId) {
    const uid = this.getCurrentUid();
    if (!uid) throw new Error('Sesión no autenticada.');
    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.phase !== 'intro' || !data.players?.[uid]) return;

      const introDismissed = { ...(data.introDismissed || {}), [uid]: true };
      const playerOrder = data.playerOrder || [];
      if (Object.keys(introDismissed).length < playerOrder.length) {
        tx.update(roomRef, { introDismissed });
        return;
      }

      tx.update(roomRef, this.buildRoundStartPatch(data, playerOrder));
    });
  },

  async dismissShipSecret(roomId) {
    const uid = this.getCurrentUid();
    if (!uid) throw new Error('Sesión no autenticada.');
    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.gameMode !== 'ship' || data.phase !== 'premise' || !data.players?.[uid]) return;

      const shipSecretsReady = { ...(data.shipSecretsReady || {}), [uid]: true };
      const playerOrder = data.playerOrder || [];
      if (Object.keys(shipSecretsReady).length < playerOrder.length) {
        tx.update(roomRef, { shipSecretsReady });
        return;
      }

      tx.update(roomRef, {
        shipSecretsReady,
        phase: 'debate',
        phaseEndsAt: Date.now() + 30000
      });
    });
  },

  async advancePhase(roomId, expectedCurrentPhase, nextPhase, durationMs = null) {
    const uid = this.getCurrentUid();
    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.hostUid !== uid) return;
      if (data.phase !== expectedCurrentPhase) return;
      if (data.accusation?.active) return;

      tx.update(roomRef, {
        phase: nextPhase,
        phaseEndsAt: durationMs ? Date.now() + durationMs : null
      });
    });
  },

  async submitAnswer(roomId, rawText, forceCurrentTurn = false) {
    if (!forceCurrentTurn) {
      Security.assertRateLimit('submitAnswer', 400);
    }
    const myUid = this.getCurrentUid();
    if (!myUid) throw new Error('Sesión no autenticada.');

    const clean = Security.sanitizeText(rawText || '', 160) || '(Sin respuesta)';
    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();
      if (data.phase !== 'writing') return;
      if (!data.players?.[myUid]) throw new Error('Solo los 3 jugadores pueden responder.');

      if (data.gameMode === 'complete') {
        const turnIdx = data.storyTurnIdx || 0;
        const activeUid = data.storyOrder?.[turnIdx];
        if (!activeUid) return;
        if (!forceCurrentTurn && activeUid !== myUid) {
          throw new Error('Aún no es tu turno de escribir.');
        }
        if (forceCurrentTurn && data.hostUid !== myUid && activeUid !== myUid) {
          return;
        }
        if (data.answers?.[activeUid]) return;

        const answers = { ...(data.answers || {}), [activeUid]: clean };
        const nextIdx = turnIdx + 1;
        const finished = nextIdx >= (data.storyOrder || []).length;

        tx.update(roomRef, {
          answers,
          storyTurnIdx: nextIdx,
          phase: finished ? 'voting' : 'writing',
          phaseEndsAt: finished ? null : Date.now() + 20000
        });
        return;
      }

      const answers = { ...(data.answers || {}), [myUid]: clean };
      const allAnswered = Object.keys(answers).length >= (data.playerOrder || []).length;

      tx.update(roomRef, {
        answers,
        phase: allAnswered ? 'voting' : 'writing',
        phaseEndsAt: allAnswered ? null : data.phaseEndsAt
      });
    });
  },

  async castVote(roomId, voteTarget) {
    Security.assertRateLimit('castVote', 500);
    const myUid = this.getCurrentUid();
    if (!myUid) throw new Error('Sesión no autenticada.');

    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();

      if (data.phase !== 'voting') {
        throw new Error('La votación no está activa en este momento.');
      }

      const isPlayer = Boolean(data.players?.[myUid]);
      const isSpectator = Boolean(data.spectators?.[myUid]);
      if (!isPlayer && !isSpectator) {
        throw new Error('Participante no válido en la sala.');
      }

      const isComplete = data.gameMode === 'complete';
      const isDignity = data.gameMode === 'dignity';
      const isShip = data.gameMode === 'ship';
      if (isComplete || isDignity) {
        if (voteTarget !== 'yes' && voteTarget !== 'no') {
          throw new Error('Voto no válido.');
        }
      } else {
        if (voteTarget === myUid) throw new Error('No puedes votarte a ti mismo.');
        if (!data.players?.[voteTarget]) {
          throw new Error('Participante no válido en la sala.');
        }
      }

      const votes = { ...(data.votes || {}), [myUid]: voteTarget };
      const expectedVotes =
        (data.playerOrder || []).length + Object.keys(data.spectators || {}).length;

      if (Object.keys(votes).length < expectedVotes) {
        tx.update(roomRef, { votes });
        return;
      }

      let winnerUid = null;
      let sacrificedUid = null;
      let yesUids = [];
      const updatedPlayers = { ...data.players };

      if (isComplete) {
        let yesCount = 0;
        let noCount = 0;
        Object.values(votes).forEach((val) => {
          if (val === 'yes') yesCount += 1;
          else if (val === 'no') noCount += 1;
        });
        winnerUid = yesCount > noCount ? data.storyOrder?.[2] || null : null;
        if (winnerUid && updatedPlayers[winnerUid]) {
          updatedPlayers[winnerUid] = {
            ...updatedPlayers[winnerUid],
            score: (updatedPlayers[winnerUid].score || 0) + 1
          };
        }
      } else if (isDignity) {
        yesUids = (data.playerOrder || []).filter((pUid) => votes[pUid] === 'yes');
        yesUids.forEach((pUid) => {
          if (updatedPlayers[pUid]) {
            updatedPlayers[pUid] = {
              ...updatedPlayers[pUid],
              score: (updatedPlayers[pUid].score || 0) + 1
            };
          }
        });
      } else if (isShip) {
        const tally = {};
        Object.values(votes).forEach((votedUid) => {
          tally[votedUid] = (tally[votedUid] || 0) + 1;
        });
        const maxVotes = Math.max(...Object.values(tally));
        const topCandidates = Object.entries(tally)
          .filter(([, count]) => count === maxVotes)
          .map(([uid]) => uid);
        sacrificedUid = topCandidates.length === 1 ? topCandidates[0] : null;
        if (sacrificedUid) {
          (data.playerOrder || []).forEach((pUid) => {
            if (pUid !== sacrificedUid && updatedPlayers[pUid]) {
              updatedPlayers[pUid] = {
                ...updatedPlayers[pUid],
                score: (updatedPlayers[pUid].score || 0) + 1
              };
            }
          });
        }
      } else {
        const tally = {};
        Object.values(votes).forEach((votedUid) => {
          tally[votedUid] = (tally[votedUid] || 0) + 1;
        });

        const maxVotes = Math.max(...Object.values(tally));
        const topCandidates = Object.entries(tally)
          .filter(([, count]) => count === maxVotes)
          .map(([uid]) => uid);

        // Solo gana 1 candidato si tiene mayoría estricta de votos
        winnerUid = topCandidates.length === 1 ? topCandidates[0] : null;
        if (winnerUid && updatedPlayers[winnerUid]) {
          updatedPlayers[winnerUid] = {
            ...updatedPlayers[winnerUid],
            score: (updatedPlayers[winnerUid].score || 0) + 1
          };
        }
      }

      const maxPossibleRounds =
        isComplete || isShip || isDignity || data.gameMode === 'bomb'
          ? data.totalRounds || (isComplete ? 3 : 10)
          : Math.min(data.totalRounds || 10, (data.deck || []).length);
      const reachedEnd = (data.round || 1) >= maxPossibleRounds;

      tx.update(roomRef, {
        votes,
        players: updatedPlayers,
        lastRoundWinner: winnerUid,
        lastRoundSacrificed: sacrificedUid,
        lastRoundYesUids: yesUids,
        lastRoundVotes: votes,
        status: reachedEnd ? 'gameover' : 'playing',
        phase: reachedEnd ? 'gameover' : 'verdict',
        phaseEndsAt: null
      });
    });
  },

  async resetForRematch(roomId) {
    const uid = this.getCurrentUid();
    const roomRef = doc(db, 'rooms', roomId);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();
      if (data.hostUid !== uid) throw new Error('Solo el anfitrión puede reiniciar.');

      const updatedPlayers = { ...data.players };
      Object.keys(updatedPlayers).forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          score: 0,
          roleId: null,
          categoryId: null,
          stanceId: null,
          roleHistory: [],
          categoryHistory: [],
          stanceHistory: [],
          storyRole: null,
          storyRoleHistory: [],
          shipSecret: null
        };
      });

      tx.update(roomRef, {
        status: 'waiting',
        phase: 'waiting',
        round: 0,
        phaseEndsAt: null,
        players: updatedPlayers,
        currentPremise: null,
        storyOrder: [],
        storyTurnIdx: 0,
        answers: {},
        votes: {},
        lastRoundWinner: null,
        lastRoundSacrificed: null,
        lastRoundYesUids: [],
        lastRoundVotes: {},
        accusation: null,
        lastAccusationResult: null
      });
    });
  },

  async startAccusation(roomId, targetUid) {
    Security.assertRateLimit('startAccusation', 1500);
    const uid = this.getCurrentUid();
    if (!uid) throw new Error('Sesión no autenticada.');
    if (!targetUid || targetUid === uid) {
      throw new Error('Debes elegir a otro jugador para acusar.');
    }

    const roomRef = doc(db, 'rooms', roomId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();

      if (!data.players?.[uid] || !data.players?.[targetUid]) {
        throw new Error('Jugador no válido para acusación.');
      }

      if (data.phase !== 'premise' && data.phase !== 'debate') {
        throw new Error('Solo puedes activar una penalización durante la premisa o el debate.');
      }

      if (data.accusation?.active) {
        throw new Error('Ya hay una acusación activa en la mesa.');
      }

      const pausedRemainingMs = data.phaseEndsAt
        ? Math.max(1000, data.phaseEndsAt - Date.now())
        : null;

      tx.update(roomRef, {
        phaseEndsAt: null,
        accusation: {
          id: `acc_${Date.now()}`,
          active: true,
          accuserUid: uid,
          targetUid,
          pausedPhase: data.phase,
          pausedRemainingMs,
          votes: {},
          startedAt: Date.now()
        }
      });
    });
  },

  async castAccusationVote(roomId, votedUid) {
    Security.assertRateLimit('castAccusationVote', 500);
    const myUid = this.getCurrentUid();
    if (!myUid) throw new Error('Sesión no autenticada.');

    const roomRef = doc(db, 'rooms', roomId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('La sala ya no existe.');
      const data = snap.data();

      const acc = data.accusation;
      if (!acc?.active) {
        throw new Error('No hay ninguna acusación activa.');
      }

      if (!data.players?.[myUid] || !data.players?.[votedUid]) {
        throw new Error('Solo los jugadores de la mesa pueden votar en la acusación.');
      }

      if (myUid === acc.targetUid) {
        throw new Error('El jugador acusado no puede votar en esta acusación.');
      }

      const votes = { ...(acc.votes || {}), [myUid]: votedUid };
      const expectedVotes = (data.playerOrder || []).filter((uid) => uid !== acc.targetUid).length;

      if (Object.keys(votes).length < expectedVotes) {
        tx.update(roomRef, {
          accusation: {
            ...acc,
            votes
          }
        });
        return;
      }

      // Si ambos (2 votos) marcan al acusado, se le resta 1 punto al acusado.
      // Si solo 1 (o ninguno) lo marca, se le resta 1 punto al acusador.
      const targetVotes = Object.values(votes).filter((v) => v === acc.targetUid).length;
      const approved = targetVotes >= 2;
      const penalizedUid = approved ? acc.targetUid : acc.accuserUid;

      const updatedPlayers = { ...data.players };
      if (updatedPlayers[penalizedUid]) {
        updatedPlayers[penalizedUid] = {
          ...updatedPlayers[penalizedUid],
          score: (updatedPlayers[penalizedUid].score || 0) - 1
        };
      }

      const resumedEndsAt = acc.pausedRemainingMs
        ? Date.now() + acc.pausedRemainingMs
        : null;

      tx.update(roomRef, {
        players: updatedPlayers,
        phaseEndsAt: resumedEndsAt,
        accusation: null,
        lastAccusationResult: {
          id: acc.id,
          accuserUid: acc.accuserUid,
          targetUid: acc.targetUid,
          penalizedUid,
          approved,
          at: Date.now()
        }
      });
    });
  }
};
