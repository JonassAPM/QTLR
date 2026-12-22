/**
 * Motor Local (Pass-and-Play) - ¿Quién tiene la razón?
 * Misma máquina de estados en memoria, sin sala ni código de Firebase.
 */

import {
  createDefaultDeck,
  STORY_PROMPTS,
  STORY_ROLE_IDS,
  SHIP_DILEMMAS,
  SHIP_SECRETS,
  DIGNITY_QUESTIONS,
  BOMB_SITUATIONS
} from './default-deck.js';
import {
  assignRoundIdentities,
  assignStoryRoles,
  buildDerangementMap,
  normalizeCompleteRounds,
  shuffleArray
} from './game-engine.js';
import { Security } from './security.js';

export const LocalEngine = {
  room: null,
  onUpdateCallback: null,
  pendingDeck: createDefaultDeck(),

  emit() {
    if (this.onUpdateCallback && this.room) {
      this.onUpdateCallback(structuredClone(this.room));
    }
  },

  subscribe(onUpdate) {
    this.onUpdateCallback = onUpdate;
  },

  stop() {
    this.onUpdateCallback = null;
    this.room = null;
  },

  getPendingDeck() {
    return this.pendingDeck;
  },

  createLocalMatch(rawNames, totalRounds, debateDuration, gameMode = 'classic') {
    const names = rawNames.map((raw, idx) => {
      const fallback = `Jugador ${idx + 1}`;
      const candidate = raw && raw.trim().length > 0 ? raw : fallback;
      const check = Security.validatePlayerName(candidate);
      if (!check.valid) {
        throw new Error(`Jugador ${idx + 1}: ${check.error}`);
      }
      return check.value;
    });

    const uniqueNames = new Set(names.map((n) => n.toLowerCase()));
    if (uniqueNames.size < 3) {
      throw new Error('Los 3 jugadores deben tener nombres distintos.');
    }

    const deck = this.pendingDeck.map((c) => ({ ...c, used: false }));
    if (deck.length < Security.MIN_CARDS) {
      throw new Error(`Se necesitan al menos ${Security.MIN_CARDS} cartas en el mazo.`);
    }

    const allowedModes = ['classic', 'quick', 'complete', 'ship', 'dignity', 'bomb'];
    const safeMode = allowedModes.includes(gameMode) ? gameMode : 'classic';

    const maxRounds = Math.max(1, deck.length);
    const clampedRounds =
      safeMode === 'complete'
        ? normalizeCompleteRounds(totalRounds, maxRounds)
        : Math.max(1, Math.min(maxRounds, Math.floor(Number(totalRounds) || 10)));

    const now = Date.now();
    const playerOrder = ['local_p1', 'local_p2', 'local_p3'];
    const players = {};
    playerOrder.forEach((uid, idx) => {
      players[uid] = {
        uid,
        name: names[idx],
        score: 0,
        roleId: null,
        categoryId: null,
        stanceId: null,
        roleHistory: [],
        categoryHistory: [],
        stanceHistory: [],
        connected: true,
        joinedAt: now + idx
      };
    });

    this.room = {
      isLocal: true,
      roomId: 'LOCAL',
      hostUid: 'local_p1',
      allowSpectators: false,
      gameMode: safeMode,
      status: 'playing',
      phase: 'intro',
      round: 0,
      totalRounds: clampedRounds,
      debateDuration: 60,
      phaseEndsAt: null,
      createdAt: now,
      players,
      spectators: {},
      playerOrder,
      currentPremise: null,
      storyOrder: [],
      storyTurnIdx: 0,
      usedStoryPrompts: [],
      answers: {},
      localWriting: {
        writerIdx: 0,
        ready: false
      },
      votes: {},
      localVoting: {
        voterIdx: 0,
        ready: false,
        candidateOrder: []
      },
      lastRoundWinner: null,
      lastRoundVotes: {},
      accusation: null,
      lastAccusationResult: null,
      deck
    };

    this.emit();
    return this.room;
  },

  dismissModeIntro() {
    if (!this.room || this.room.phase !== 'intro') return;
    this.startRound();
  },

  startRound() {
    if (!this.room) return;

    if (this.room.gameMode === 'complete') {
      let usedPrompts = [...(this.room.usedStoryPrompts || [])];
      let available = STORY_PROMPTS.filter((p) => !usedPrompts.includes(p));
      if (available.length === 0) {
        usedPrompts = [];
        available = STORY_PROMPTS;
      }
      const chosenPrompt =
        available[Math.floor(Math.random() * available.length)];
      usedPrompts.push(chosenPrompt);

      const nextRound = (this.room.round || 0) + 1;
      const assignedStoryRoles = assignStoryRoles(
        this.room.players,
        this.room.playerOrder,
        nextRound
      );
      const updatedPlayers = { ...this.room.players };
      const roleToUid = {};
      this.room.playerOrder.forEach((pUid, idx) => {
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

      this.room = {
        ...this.room,
        status: 'playing',
        phase: 'dealing',
        round: (this.room.round || 0) + 1,
        phaseEndsAt: Date.now() + 4000,
        players: updatedPlayers,
        currentPremise: { id: `story_${Date.now()}`, text: chosenPrompt },
        storyOrder,
        storyTurnIdx: 0,
        usedStoryPrompts: usedPrompts,
        answers: {},
        localWriting: { writerIdx: 0, ready: false },
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
        lastRoundWinner: null,
        lastRoundVotes: {},
        accusation: null
      };
      this.emit();
      return;
    }

    if (this.room.gameMode === 'ship') {
      let usedDilemmas = [...(this.room.usedShipDilemmas || [])];
      let availDilemmas = SHIP_DILEMMAS.filter((d) => !usedDilemmas.includes(d));
      if (availDilemmas.length === 0) {
        usedDilemmas = [];
        availDilemmas = SHIP_DILEMMAS;
      }
      const chosenDilemma =
        availDilemmas[Math.floor(Math.random() * availDilemmas.length)];
      usedDilemmas.push(chosenDilemma);

      let usedSecrets = [...(this.room.usedShipSecrets || [])];
      let availSecrets = SHIP_SECRETS.filter((s) => !usedSecrets.includes(s));
      if (availSecrets.length < this.room.playerOrder.length) {
        usedSecrets = [];
        availSecrets = [...SHIP_SECRETS];
      }
      const shuffledSecrets = shuffleArray(availSecrets);
      const updatedPlayers = { ...this.room.players };
      this.room.playerOrder.forEach((pUid, idx) => {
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

      this.room = {
        ...this.room,
        status: 'playing',
        phase: 'dealing',
        round: (this.room.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `ship_${Date.now()}`, text: chosenDilemma },
        usedShipDilemmas: usedDilemmas,
        usedShipSecrets: usedSecrets,
        localSecrets: { readerIdx: 0, ready: false },
        answers: {},
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
        lastRoundWinner: null,
        lastRoundSacrificed: null,
        lastRoundVotes: {},
        accusation: null
      };
      this.emit();
      return;
    }

    if (this.room.gameMode === 'dignity') {
      let usedDignity = [...(this.room.usedDignityQuestions || [])];
      let availDignity = DIGNITY_QUESTIONS.filter((q) => !usedDignity.includes(q));
      if (availDignity.length === 0) {
        usedDignity = [];
        availDignity = DIGNITY_QUESTIONS;
      }
      const chosenQ =
        availDignity[Math.floor(Math.random() * availDignity.length)];
      usedDignity.push(chosenQ);

      const updatedPlayers = { ...this.room.players };
      this.room.playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: null,
          shipSecret: null
        };
      });

      this.room = {
        ...this.room,
        status: 'playing',
        phase: 'dealing',
        round: (this.room.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `dignity_${Date.now()}`, text: chosenQ },
        usedDignityQuestions: usedDignity,
        answers: {},
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
        lastRoundWinner: null,
        lastRoundYesUids: [],
        lastRoundVotes: {},
        accusation: null
      };
      this.emit();
      return;
    }

    if (this.room.gameMode === 'bomb') {
      let usedBomb = [...(this.room.usedBombSituations || [])];
      let availBomb = BOMB_SITUATIONS.filter((s) => !usedBomb.includes(s));
      if (availBomb.length === 0) {
        usedBomb = [];
        availBomb = BOMB_SITUATIONS;
      }
      const chosenSit = availBomb[Math.floor(Math.random() * availBomb.length)];
      usedBomb.push(chosenSit);

      const updatedPlayers = { ...this.room.players };
      this.room.playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: null,
          shipSecret: null
        };
      });

      this.room = {
        ...this.room,
        status: 'playing',
        phase: 'dealing',
        round: (this.room.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `bomb_${Date.now()}`, text: chosenSit },
        usedBombSituations: usedBomb,
        bombAssigned: {},
        answers: {},
        localWriting: { writerIdx: 0, ready: false },
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
        lastRoundWinner: null,
        lastRoundVotes: {},
        accusation: null
      };
      this.emit();
      return;
    }

    let deck = [...(this.room.deck || [])];
    let unused = deck.filter((c) => !c.used);
    if (unused.length === 0) {
      deck = deck.map((c) => ({ ...c, used: false }));
      unused = deck;
    }

    const chosenCard = unused[Math.floor(Math.random() * unused.length)];
    const updatedDeck = deck.map((c) =>
      c.id === chosenCard.id ? { ...c, used: true } : c
    );

    const isQuick = this.room.gameMode === 'quick';
    const updatedPlayers = { ...this.room.players };
    if (isQuick) {
      this.room.playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null
        };
      });
    } else {
      const { assignedCategories, assignedRoles, assignedStances } =
        assignRoundIdentities(this.room.players, this.room.playerOrder);

      this.room.playerOrder.forEach((pUid, idx) => {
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

    this.room = {
      ...this.room,
      status: 'playing',
      phase: 'dealing',
      round: (this.room.round || 0) + 1,
      phaseEndsAt: Date.now() + 4000,
      players: updatedPlayers,
      currentPremise: { id: chosenCard.id, text: chosenCard.text },
      answers: {},
      localWriting: {
        writerIdx: 0,
        ready: false
      },
      votes: {},
      localVoting: {
        voterIdx: 0,
        ready: false,
        candidateOrder: []
      },
      lastRoundWinner: null,
      lastRoundVotes: {},
      accusation: null,
      deck: updatedDeck
    };

    this.emit();
  },

  advancePhase(expectedCurrentPhase, nextPhase, durationMs = null) {
    if (!this.room) return;
    if (this.room.phase !== expectedCurrentPhase) return;
    if (this.room.accusation?.active) return;

    const patch = {
      phase: nextPhase,
      phaseEndsAt: durationMs ? Date.now() + durationMs : null
    };

    if (nextPhase === 'premise' && this.room.gameMode === 'ship') {
      patch.localSecrets = { readerIdx: 0, ready: false };
      patch.phaseEndsAt = null;
    }

    if (nextPhase === 'writing') {
      patch.answers = {};
      patch.localWriting = {
        writerIdx: 0,
        ready: false
      };
      patch.phaseEndsAt = null;
    }

    if (nextPhase === 'voting') {
      patch.votes = {};
      patch.localVoting = {
        voterIdx: 0,
        ready: false,
        candidateOrder: []
      };
    }

    this.room = { ...this.room, ...patch };
    this.emit();
  },

  setLocalSecretReady() {
    if (!this.room || this.room.phase !== 'premise' || this.room.gameMode !== 'ship') return;
    const ls = this.room.localSecrets || { readerIdx: 0, ready: false };
    this.room = {
      ...this.room,
      localSecrets: { readerIdx: ls.readerIdx, ready: true }
    };
    this.emit();
  },

  advanceLocalSecretReader() {
    if (!this.room || this.room.phase !== 'premise' || this.room.gameMode !== 'ship') return;
    const ls = this.room.localSecrets || { readerIdx: 0, ready: false };
    const nextIdx = ls.readerIdx + 1;
    if (nextIdx >= this.room.playerOrder.length) {
      this.room = {
        ...this.room,
        phase: 'debate',
        phaseEndsAt: Date.now() + 30000,
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] }
      };
    } else {
      this.room = {
        ...this.room,
        localSecrets: { readerIdx: nextIdx, ready: false }
      };
    }
    this.emit();
  },

  setLocalWriteReady() {
    if (!this.room || this.room.phase !== 'writing') return;
    const lw = this.room.localWriting || { writerIdx: 0, ready: false };
    this.room = {
      ...this.room,
      localWriting: {
        writerIdx: lw.writerIdx,
        ready: true
      },
      phaseEndsAt: Date.now() + 20000
    };
    this.emit();
  },

  submitAnswer(rawText) {
    if (!this.room || this.room.phase !== 'writing') return;
    const isComplete = this.room.gameMode === 'complete';
    const order = isComplete ? this.room.storyOrder || [] : this.room.playerOrder;
    const lw = this.room.localWriting || { writerIdx: 0, ready: false };
    const writerUid = order[lw.writerIdx];
    if (!writerUid) return;

    const clean = Security.sanitizeText(rawText || '', 160) || '(Sin respuesta)';
    const answers = { ...(this.room.answers || {}), [writerUid]: clean };
    const nextIdx = lw.writerIdx + 1;

    if (nextIdx >= order.length) {
      this.room = {
        ...this.room,
        answers,
        storyTurnIdx: nextIdx,
        phase: 'voting',
        phaseEndsAt: null,
        localWriting: { writerIdx: nextIdx, ready: false },
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] }
      };
    } else {
      this.room = {
        ...this.room,
        answers,
        storyTurnIdx: nextIdx,
        phaseEndsAt: null,
        localWriting: { writerIdx: nextIdx, ready: false }
      };
    }
    this.emit();
  },

  setLocalVoteReady() {
    if (!this.room || this.room.phase !== 'voting') return;
    const lv = this.room.localVoting || { voterIdx: 0, ready: false, candidateOrder: [] };
    const voterUid = this.room.playerOrder[lv.voterIdx];
    if (!voterUid) return;

    const others =
      this.room.gameMode === 'complete' || this.room.gameMode === 'dignity'
        ? []
        : this.room.playerOrder.filter((uid) => uid !== voterUid);
    this.room = {
      ...this.room,
      localVoting: {
        voterIdx: lv.voterIdx,
        ready: true,
        candidateOrder: shuffleArray(others)
      }
    };
    this.emit();
  },

  castVote(voteTarget) {
    if (!this.room || this.room.phase !== 'voting') {
      throw new Error('La votación no está activa en este momento.');
    }

    const lv = this.room.localVoting || { voterIdx: 0, ready: false, candidateOrder: [] };
    const voterUid = this.room.playerOrder[lv.voterIdx];
    if (!voterUid) throw new Error('Voto no válido.');

    const isComplete = this.room.gameMode === 'complete';
    const isDignity = this.room.gameMode === 'dignity';
    if (isComplete || isDignity) {
      if (voteTarget !== 'yes' && voteTarget !== 'no') {
        throw new Error('Voto no válido.');
      }
    } else if (voteTarget === voterUid || !this.room.players[voteTarget]) {
      throw new Error('Voto no válido.');
    }

    const votes = { ...(this.room.votes || {}), [voterUid]: voteTarget };
    const nextIdx = lv.voterIdx + 1;

    this.room = {
      ...this.room,
      votes,
      localVoting: {
        voterIdx: nextIdx,
        ready: false,
        candidateOrder: []
      }
    };
    this.emit();
  },

  revealVerdict() {
    if (!this.room || this.room.phase !== 'voting') return;
    const votes = this.room.votes || {};
    if (Object.keys(votes).length < this.room.playerOrder.length) return;

    const isComplete = this.room.gameMode === 'complete';
    const isDignity = this.room.gameMode === 'dignity';
    const isShip = this.room.gameMode === 'ship';
    let winnerUid = null;
    let sacrificedUid = null;
    let yesUids = [];
    const updatedPlayers = { ...this.room.players };

    if (isComplete) {
      let yesCount = 0;
      let noCount = 0;
      Object.values(votes).forEach((val) => {
        if (val === 'yes') yesCount += 1;
        else if (val === 'no') noCount += 1;
      });
      winnerUid = yesCount > noCount ? this.room.storyOrder?.[2] || null : null;
      if (winnerUid && updatedPlayers[winnerUid]) {
        updatedPlayers[winnerUid] = {
          ...updatedPlayers[winnerUid],
          score: (updatedPlayers[winnerUid].score || 0) + 1
        };
      }
    } else if (isDignity) {
      yesUids = this.room.playerOrder.filter((pUid) => votes[pUid] === 'yes');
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
        this.room.playerOrder.forEach((pUid) => {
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

      winnerUid = topCandidates.length === 1 ? topCandidates[0] : null;
      if (winnerUid && updatedPlayers[winnerUid]) {
        updatedPlayers[winnerUid] = {
          ...updatedPlayers[winnerUid],
          score: (updatedPlayers[winnerUid].score || 0) + 1
        };
      }
    }

    const maxPossibleRounds =
      isComplete || isShip || isDignity || this.room.gameMode === 'bomb'
        ? this.room.totalRounds || (isComplete ? 3 : 10)
        : Math.min(this.room.totalRounds || 10, (this.room.deck || []).length);
    const reachedEnd = (this.room.round || 1) >= maxPossibleRounds;

    this.room = {
      ...this.room,
      players: updatedPlayers,
      lastRoundWinner: winnerUid,
      lastRoundSacrificed: sacrificedUid,
      lastRoundYesUids: yesUids,
      lastRoundVotes: votes,
      status: reachedEnd ? 'gameover' : 'playing',
      phase: reachedEnd ? 'gameover' : 'verdict',
      phaseEndsAt: null
    };
    this.emit();
  },

  startAccusation(accuserUid, targetUid) {
    if (!this.room) return;
    if (!accuserUid || !targetUid || accuserUid === targetUid) {
      throw new Error('Debes elegir un acusador y un acusado distintos.');
    }
    if (this.room.phase !== 'premise' && this.room.phase !== 'debate') {
      throw new Error('Solo puedes activar una penalización durante la premisa o el debate.');
    }
    if (this.room.accusation?.active) {
      throw new Error('Ya hay una acusación activa en la mesa.');
    }

    const pausedRemainingMs = this.room.phaseEndsAt
      ? Math.max(1000, this.room.phaseEndsAt - Date.now())
      : null;

    this.room = {
      ...this.room,
      phaseEndsAt: null,
      accusation: {
        id: `acc_${Date.now()}`,
        active: true,
        accuserUid,
        targetUid,
        eligibleVoters: this.room.playerOrder.filter((uid) => uid !== targetUid),
        pausedPhase: this.room.phase,
        pausedRemainingMs,
        votes: {},
        localVoterIdx: 0,
        localReady: false,
        candidateOrder: [],
        startedAt: Date.now()
      }
    };
    this.emit();
  },

  setLocalAccusationReady() {
    const acc = this.room?.accusation;
    if (!acc?.active) return;

    this.room = {
      ...this.room,
      accusation: {
        ...acc,
        localReady: true,
        candidateOrder: shuffleArray(this.room.playerOrder)
      }
    };
    this.emit();
  },

  castAccusationVote(votedUid) {
    const acc = this.room?.accusation;
    if (!acc?.active) {
      throw new Error('No hay ninguna acusación activa.');
    }

    const eligibleVoters =
      acc.eligibleVoters || this.room.playerOrder.filter((uid) => uid !== acc.targetUid);
    const idx = acc.localVoterIdx ?? 0;
    const voterUid = eligibleVoters[idx];
    if (!voterUid || !this.room.players[votedUid]) {
      throw new Error('Voto de acusación no válido.');
    }

    const votes = { ...(acc.votes || {}), [voterUid]: votedUid };
    const nextIdx = idx + 1;

    if (nextIdx < eligibleVoters.length) {
      this.room = {
        ...this.room,
        accusation: {
          ...acc,
          votes,
          localVoterIdx: nextIdx,
          localReady: false,
          candidateOrder: []
        }
      };
      this.emit();
      return;
    }

    if (this.room.gameMode === 'ship') {
      let usedDilemmas = [...(this.room.usedShipDilemmas || [])];
      let availDilemmas = SHIP_DILEMMAS.filter((d) => !usedDilemmas.includes(d));
      if (availDilemmas.length === 0) {
        usedDilemmas = [];
        availDilemmas = SHIP_DILEMMAS;
      }
      const chosenDilemma =
        availDilemmas[Math.floor(Math.random() * availDilemmas.length)];
      usedDilemmas.push(chosenDilemma);

      let usedSecrets = [...(this.room.usedShipSecrets || [])];
      let availSecrets = SHIP_SECRETS.filter((s) => !usedSecrets.includes(s));
      if (availSecrets.length < this.room.playerOrder.length) {
        usedSecrets = [];
        availSecrets = [...SHIP_SECRETS];
      }
      const shuffledSecrets = shuffleArray(availSecrets);
      const updatedPlayers = { ...this.room.players };
      this.room.playerOrder.forEach((pUid, idx) => {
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

      this.room = {
        ...this.room,
        status: 'playing',
        phase: 'dealing',
        round: (this.room.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `ship_${Date.now()}`, text: chosenDilemma },
        usedShipDilemmas: usedDilemmas,
        usedShipSecrets: usedSecrets,
        localSecrets: { readerIdx: 0, ready: false },
        answers: {},
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
        lastRoundWinner: null,
        lastRoundSacrificed: null,
        lastRoundVotes: {},
        accusation: null
      };
      this.emit();
      return;
    }

    if (this.room.gameMode === 'dignity') {
      let usedDignity = [...(this.room.usedDignityQuestions || [])];
      let availDignity = DIGNITY_QUESTIONS.filter((q) => !usedDignity.includes(q));
      if (availDignity.length === 0) {
        usedDignity = [];
        availDignity = DIGNITY_QUESTIONS;
      }
      const chosenQ =
        availDignity[Math.floor(Math.random() * availDignity.length)];
      usedDignity.push(chosenQ);

      const updatedPlayers = { ...this.room.players };
      this.room.playerOrder.forEach((pUid) => {
        updatedPlayers[pUid] = {
          ...updatedPlayers[pUid],
          roleId: null,
          categoryId: null,
          stanceId: null,
          storyRole: null,
          shipSecret: null
        };
      });

      this.room = {
        ...this.room,
        status: 'playing',
        phase: 'dealing',
        round: (this.room.round || 0) + 1,
        phaseEndsAt: Date.now() + 2000,
        players: updatedPlayers,
        currentPremise: { id: `dignity_${Date.now()}`, text: chosenQ },
        usedDignityQuestions: usedDignity,
        answers: {},
        votes: {},
        localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
        lastRoundWinner: null,
        lastRoundYesUids: [],
        lastRoundVotes: {},
        accusation: null
      };
      this.emit();
      return;
    }

    const targetVotes = Object.values(votes).filter((v) => v === acc.targetUid).length;
    const approved = targetVotes >= 2;
    const penalizedUid = approved ? acc.targetUid : acc.accuserUid;

    const updatedPlayers = { ...this.room.players };
    if (updatedPlayers[penalizedUid]) {
      updatedPlayers[penalizedUid] = {
        ...updatedPlayers[penalizedUid],
        score: (updatedPlayers[penalizedUid].score || 0) - 1
      };
    }

    const resumedEndsAt = acc.pausedRemainingMs
      ? Date.now() + acc.pausedRemainingMs
      : null;

    this.room = {
      ...this.room,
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
    };
    this.emit();
  },

  resetForRematch() {
    if (!this.room) return;
    const updatedPlayers = { ...this.room.players };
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
        storyRoleHistory: []
      };
    });

    this.room = {
      ...this.room,
      status: 'playing',
      phase: 'intro',
      round: 0,
      phaseEndsAt: null,
      players: updatedPlayers,
      currentPremise: null,
      storyOrder: [],
      storyTurnIdx: 0,
      answers: {},
      localWriting: { writerIdx: 0, ready: false },
      votes: {},
      localVoting: { voterIdx: 0, ready: false, candidateOrder: [] },
      lastRoundWinner: null,
      lastRoundVotes: {},
      accusation: null,
      lastAccusationResult: null,
      deck: this.room.deck.map((c) => ({ ...c, used: false }))
    };
    this.emit();
  },

  // Gestión de mazo local (en sala de configuración o en partida)
  getActiveDeck() {
    return this.room ? this.room.deck : this.pendingDeck;
  },

  setActiveDeck(nextDeck) {
    if (this.room) {
      this.room = { ...this.room, deck: nextDeck };
      this.emit();
    } else {
      this.pendingDeck = nextDeck;
    }
  },

  addCard(rawText) {
    const check = Security.validateCardText(rawText);
    if (!check.valid) throw new Error(check.error);

    const deck = this.getActiveDeck();
    if (deck.length >= Security.MAX_CARDS) {
      throw new Error(`El mazo alcanzó el máximo de ${Security.MAX_CARDS} cartas.`);
    }
    if (deck.some((c) => c.text.toLowerCase() === check.value.toLowerCase())) {
      throw new Error('Esa premisa ya existe en el mazo.');
    }

    const newCard = {
      id: `card_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      text: check.value,
      used: false
    };
    this.setActiveDeck([...deck, newCard]);
    return newCard;
  },

  editCard(cardId, rawNewText) {
    const check = Security.validateCardText(rawNewText);
    if (!check.valid) throw new Error(check.error);

    const deck = this.getActiveDeck();
    if (deck.some((c) => c.id !== cardId && c.text.toLowerCase() === check.value.toLowerCase())) {
      throw new Error('Ya existe otra carta con ese mismo texto.');
    }
    this.setActiveDeck(
      deck.map((c) => (c.id === cardId ? { ...c, text: check.value } : c))
    );
  },

  deleteCard(cardId) {
    const deck = this.getActiveDeck();
    if (deck.length <= Security.MIN_CARDS) {
      throw new Error(`Debe haber al menos ${Security.MIN_CARDS} cartas en el mazo.`);
    }
    this.setActiveDeck(deck.filter((c) => c.id !== cardId));
  },

  async importDeckJSON(file) {
    if (!file) throw new Error('No se seleccionó ningún archivo.');
    if (file.size > Security.MAX_FILE_SIZE_BYTES) {
      throw new Error('El archivo excede el límite permitido de 150 KB.');
    }
    const rawText = await file.text();
    const result = Security.validateAndSanitizeDeckJSON(file.size, rawText);
    if (!result.valid) throw new Error(result.error);
    this.setActiveDeck(result.deck);
    return result.deck.length;
  }
};
