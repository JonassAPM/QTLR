/**
 * Controlador de Interfaz (UI) - ¿Quién sale vivo del bar?
 * Renderizado 100% seguro del DOM (solo textContent / createElement, cero innerHTML).
 */

import { initAuth } from './firebase-config.js';
import {
  CHARACTERS,
  CHARACTER_CATEGORIES,
  DEBATE_ROLES,
  STORY_ROLES,
  getRoleLegend
} from './default-deck.js';
import { AudioFX } from './audio-fx.js';
import { DeckManager } from './deck-manager.js';
import { GameEngine, normalizeCompleteRounds } from './game-engine.js';
import { LocalEngine } from './local-engine.js';

const CIRCUMFERENCE = 2 * Math.PI * 24; // r=24 -> ~150.8

const state = {
  roomId: null,
  roomData: null,
  timerInterval: null,
  hostPhaseTimeout: null,
  lastPhaseKey: null,
  lastPlayerCount: 0,
  lastTickSecond: null,
  lastVotesCount: 0,
  lastScores: {},
  lastAccusationId: null,
  lastAccusationResultId: null,
  lastPremiseAnimKey: null,
  lastWritePanelKey: null,
  writePanelInterval: null,
  editingCardId: null,
  lobbyMode: 'multiplayer',
  localActivePlayerUid: 'local_p1'
};

const MODE_DISPLAY_NAMES = {
  classic: 'Clásico',
  quick: 'Escribe tus respuestas',
  complete: 'Completar',
  ship: '¿A quién tiras del barco?',
  dignity: 'Subasta de Dignidad',
  bomb: 'El peor desenlace'
};

const dom = {
  brandTitle: document.querySelector('.brand-title'),
  banner: document.getElementById('global-status-banner'),
  btnRoomPill: document.getElementById('btn-room-pill'),
  topbarRoomCode: document.getElementById('topbar-room-code'),
  btnMute: document.getElementById('btn-mute'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  sliderMasterVolume: document.getElementById('slider-master-volume'),
  btnAudioMixer: document.getElementById('btn-audio-mixer'),
  audioMixerPopover: document.getElementById('audio-mixer-popover'),
  sliderSfxVolume: document.getElementById('slider-sfx-volume'),
  sliderMusicVolume: document.getElementById('slider-music-volume'),
  valSfxVolume: document.getElementById('val-sfx-volume'),
  valMusicVolume: document.getElementById('val-music-volume'),
  btnShare: document.getElementById('btn-share'),
  btnClearCache: document.getElementById('btn-clear-cache'),
  btnTopbarBack: document.getElementById('btn-topbar-back'),
  btnMobileMute: document.getElementById('btn-mobile-mute'),
  iconMobileSoundOn: document.getElementById('icon-mobile-sound-on'),
  iconMobileSoundOff: document.getElementById('icon-mobile-sound-off'),
  btnMobileMenu: document.getElementById('btn-mobile-menu'),
  iconMenuOpen: document.getElementById('icon-menu-open'),
  iconMenuClose: document.getElementById('icon-menu-close'),
  topbarMenu: document.getElementById('topbar-menu'),
  splashScreen: document.getElementById('splash-screen'),
  btnSplashContinue: document.getElementById('btn-splash-continue'),
  btnFullscreen: document.getElementById('btn-fullscreen'),
  iconFsEnter: document.getElementById('icon-fs-enter'),
  iconFsExit: document.getElementById('icon-fs-exit'),
  modalConfirm: document.getElementById('modal-confirm'),
  btnCloseConfirm: document.getElementById('btn-close-confirm'),
  confirmTitle: document.getElementById('confirm-title'),
  confirmMessage: document.getElementById('confirm-message'),
  btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
  btnConfirmOk: document.getElementById('btn-confirm-ok'),
  lobbyTabbedCard: document.querySelector('.lobby-tabbed-card'),
  toastContainer: document.getElementById('toast-container'),

  // Vistas
  views: {
    lobby: document.getElementById('view-lobby'),
    waiting: document.getElementById('view-waiting'),
    game: document.getElementById('view-game'),
    gameover: document.getElementById('view-gameover')
  },

  // Lobby
  inputName: document.getElementById('input-player-name'),
  inputCode: document.getElementById('input-room-code'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  btnJoinRoom: document.getElementById('btn-join-room'),
  btnOpenRules: document.getElementById('btn-open-rules'),
  tabModeMultiplayer: document.getElementById('tab-mode-multiplayer'),
  tabModeLocal: document.getElementById('tab-mode-local'),
  panelMultiplayer: document.getElementById('panel-multiplayer'),
  panelLocal: document.getElementById('panel-local'),
  inputLocalP1: document.getElementById('input-local-p1'),
  inputLocalP2: document.getElementById('input-local-p2'),
  inputLocalP3: document.getElementById('input-local-p3'),
  selectLocalRounds: document.getElementById('select-local-rounds'),
  inputLocalCustomRounds: document.getElementById('input-local-custom-rounds'),
  selectLocalDuration: document.getElementById('select-local-duration'),
  selectLocalGameMode: document.getElementById('select-local-game-mode'),
  localDeckCount: document.getElementById('local-deck-count'),
  btnOpenDeckLocal: document.getElementById('btn-open-deck-local'),
  btnStartLocalGame: document.getElementById('btn-start-local-game'),
  localPlayerSwitcher: document.getElementById('local-player-switcher'),

  // Waiting
  waitingLayout: document.querySelector('.waiting-layout'),
  waitingRoomCode: document.getElementById('waiting-room-code'),
  btnCopyCode: document.getElementById('btn-copy-code'),
  waitingSeats: document.getElementById('waiting-seats'),
  waitingSpectatorsInfo: document.getElementById('waiting-spectators-info'),
  waitingVotersList: document.getElementById('waiting-voters-list'),
  waitingHostConfig: document.getElementById('waiting-host-config'),
  waitingDeckCard: document.getElementById('waiting-deck-card'),
  selectTotalRounds: document.getElementById('select-total-rounds'),
  inputCustomRounds: document.getElementById('input-custom-rounds'),
  selectDebateDuration: document.getElementById('select-debate-duration'),
  chkAllowSpectators: document.getElementById('chk-allow-spectators'),
  selectGameMode: document.getElementById('select-game-mode'),
  btnStartGame: document.getElementById('btn-start-game'),
  btnLeaveWaiting: document.getElementById('btn-leave-waiting'),
  waitingDeckCount: document.getElementById('waiting-deck-count'),
  btnOpenDeckWaiting: document.getElementById('btn-open-deck-waiting'),

  // Game
  hudRoundLabel: document.getElementById('hud-round-label'),
  hudPhaseBadge: document.getElementById('hud-phase-badge'),
  hudScoreboard: document.getElementById('hud-scoreboard'),
  btnOpenPenalty: document.getElementById('btn-open-penalty'),
  btnOpenDeckGame: document.getElementById('btn-open-deck-game'),
  gameDeckRemaining: document.getElementById('game-deck-remaining'),
  timerContainer: document.getElementById('timer-container'),
  timerSvgBox: document.getElementById('timer-svg-box'),
  timerProgressCircle: document.getElementById('timer-progress-circle'),
  timerSeconds: document.getElementById('timer-seconds'),
  premiseCard: document.querySelector('.premise-card'),
  premiseText: document.getElementById('premise-text'),
  phaseInstruction: document.getElementById('phase-instruction'),
  btnGoVoting: document.getElementById('btn-go-voting'),

  // Role Card
  stageGrid: document.querySelector('.stage-grid'),
  roleCardScene: document.getElementById('role-card-scene'),
  myRoleCard3d: document.getElementById('my-role-card-3d'),
  myRoleFront: document.getElementById('my-role-front'),
  myRoleCategory: document.getElementById('my-role-category'),
  myRoleStance: document.getElementById('my-role-stance'),
  myRoleTitle: document.getElementById('my-role-title'),
  myRoleBio: document.getElementById('my-role-bio'),
  myRoleContext: document.getElementById('my-role-context'),
  myRoleFocus: document.getElementById('my-role-focus'),

  // Table & Floating Action Modal
  tablePlayersGrid: document.getElementById('table-players-grid'),
  modalAction: document.getElementById('modal-action'),
  actionPanel: document.getElementById('action-panel'),

  // Game Over
  gameoverHeading: document.getElementById('gameover-heading'),
  podiumStandings: document.getElementById('podium-standings'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnBackLobby: document.getElementById('btn-back-lobby'),

  // Deck Modal
  modalDeck: document.getElementById('modal-deck'),
  btnCloseDeckModal: document.getElementById('btn-close-deck-modal'),
  inputNewCard: document.getElementById('input-new-card'),
  btnAddCard: document.getElementById('btn-add-card'),
  btnExportDeck: document.getElementById('btn-export-deck'),
  inputImportDeck: document.getElementById('input-import-deck'),
  deckCardsList: document.getElementById('deck-cards-list'),

  // Edit Card Modal
  modalEditCard: document.getElementById('modal-edit-card'),
  btnCloseEditModal: document.getElementById('btn-close-edit-modal'),
  inputEditCardText: document.getElementById('input-edit-card-text'),
  btnSaveEditCard: document.getElementById('btn-save-edit-card'),

  // Rules & Accusation Modals
  modalRules: document.getElementById('modal-rules'),
  btnCloseRulesModal: document.getElementById('btn-close-rules-modal'),
  modalAccusePick: document.getElementById('modal-accuse-pick'),
  btnCloseAccusePick: document.getElementById('btn-close-accuse-pick'),
  accusePickList: document.getElementById('accuse-pick-list'),
  modalAccusation: document.getElementById('modal-accusation'),
  accusationSummary: document.getElementById('accusation-summary'),
  accusationProgress: document.getElementById('accusation-progress'),
  accusationOptions: document.getElementById('accusation-options'),
  modalModeIntro: document.getElementById('modal-mode-intro'),
  modeIntroTitle: document.getElementById('mode-intro-title'),
  modeIntroDesc: document.getElementById('mode-intro-desc'),
  modeIntroStatus: document.getElementById('mode-intro-status'),
  btnCloseModeIntro: document.getElementById('btn-close-mode-intro')
};

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast-item ${type}`;
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('is-leaving');
  }, 3150);
  setTimeout(() => {
    toast.remove();
  }, 3380);
}

const modalCloseTimers = new WeakMap();

function showModal(el) {
  if (!el) return;
  const prevTimer = modalCloseTimers.get(el);
  if (prevTimer) {
    clearTimeout(prevTimer);
    modalCloseTimers.delete(el);
  }
  el.classList.remove('is-closing', 'hidden');
}

function hideModal(el) {
  if (!el || el.classList.contains('hidden') || el.classList.contains('is-closing')) {
    return;
  }
  el.classList.add('is-closing');
  const timer = setTimeout(() => {
    el.classList.add('hidden');
    el.classList.remove('is-closing');
    modalCloseTimers.delete(el);
  }, 180);
  modalCloseTimers.set(el, timer);
}

function showBanner(message, isError = false) {
  dom.banner.textContent = message;
  dom.banner.classList.toggle('error', isError);
  dom.banner.classList.remove('hidden');
}

function hideBanner() {
  dom.banner.classList.add('hidden');
}

let viewSwitchTimer = null;

function switchView(targetKey) {
  const targetEl = dom.views[targetKey];
  if (!targetEl) return;

  const currentEntry = Object.entries(dom.views).find(([, el]) =>
    el.classList.contains('active')
  );
  if (currentEntry && currentEntry[0] === targetKey) return;

  if (viewSwitchTimer) {
    clearTimeout(viewSwitchTimer);
    viewSwitchTimer = null;
  }

  Object.entries(dom.views).forEach(([key, el]) => {
    if (key !== targetKey) el.classList.remove('is-leaving');
  });

  if (currentEntry) {
    const [, prevEl] = currentEntry;
    prevEl.classList.remove('active');
    prevEl.classList.add('is-leaving');
    viewSwitchTimer = setTimeout(() => {
      prevEl.classList.remove('is-leaving');
      targetEl.classList.add('active');
      viewSwitchTimer = null;
    }, 170);
  } else {
    targetEl.classList.add('active');
  }
}

function celebrateBurst(count = 42) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const colors = ['#dc2626', '#ef4444', '#f4f4f5', '#a1a1aa'];
  const particles = Array.from({ length: count }, () => ({
    x: canvas.width * (0.3 + Math.random() * 0.4),
    y: canvas.height * 0.45,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 13 - 4,
    size: 4 + Math.random() * 5,
    color: colors[Math.floor(Math.random() * colors.length)],
    alpha: 1,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.25
  }));

  let frame = 0;
  const tick = () => {
    frame += 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    particles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.42;
      p.rot += p.vRot;
      p.alpha -= 0.014;
      if (p.alpha > 0) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      }
    });
    if (alive && frame < 110) {
      requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(tick);
}

function clearTimers() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
  if (state.hostPhaseTimeout) {
    clearTimeout(state.hostPhaseTimeout);
    state.hostPhaseTimeout = null;
  }
  state.lastTickSecond = null;
}

async function copyRoomCode() {
  if (!state.roomId) return;
  AudioFX.playClick();
  navigator.clipboard?.writeText(state.roomId).then(
    () => {
      showToast(`Código ${state.roomId} copiado`, 'success');
      if (dom.btnCopyCode) {
        dom.btnCopyCode.textContent = '¡Copiado!';
        setTimeout(() => {
          dom.btnCopyCode.textContent = 'Copiar código';
        }, 1500);
      }
    },
    () => {
      if (!navigator.share) {
        showToast('No se pudo copiar al portapapeles', 'error');
      }
    }
  );
  if (navigator.share) {
    try {
      await navigator.share({
        title: '¿Quién tiene la razón?',
        text: state.roomId
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        showToast(`Código ${state.roomId} copiado`, 'success');
      }
    }
  }
}

function setPowerBarFill(inputEl, pct) {
  inputEl.style.setProperty('--val', `${pct}%`);
}

function updateAudioUI() {
  const { muted, master, sfx, music } = AudioFX.getVolumes();
  const isEffectivelyMuted = muted || master <= 0;
  dom.iconSoundOn.classList.toggle('hidden', isEffectivelyMuted);
  dom.iconSoundOff.classList.toggle('hidden', !isEffectivelyMuted);
  dom.iconMobileSoundOn?.classList.toggle('hidden', isEffectivelyMuted);
  dom.iconMobileSoundOff?.classList.toggle('hidden', !isEffectivelyMuted);

  const masterPct = muted ? 0 : Math.round(master * 100);
  const sfxPct = Math.round(sfx * 100);
  const musicPct = Math.round(music * 100);

  dom.sliderMasterVolume.value = String(masterPct);
  setPowerBarFill(dom.sliderMasterVolume, masterPct);

  dom.sliderSfxVolume.value = String(sfxPct);
  setPowerBarFill(dom.sliderSfxVolume, sfxPct);
  dom.valSfxVolume.textContent = `${sfxPct}%`;

  dom.sliderMusicVolume.value = String(musicPct);
  setPowerBarFill(dom.sliderMusicVolume, musicPct);
  dom.valMusicVolume.textContent = `${musicPct}%`;
}

/* ==========================================================================
   RENDERIZADO DE VISTAS
   ========================================================================== */

const customSelectMap = new WeakMap();

function syncCustomSelect(selectEl) {
  const entry = customSelectMap.get(selectEl);
  if (!entry) return;
  const { wrapper, trigger, labelEl, menuEl } = entry;
  trigger.disabled = Boolean(selectEl.disabled);
  const selectedOpt = selectEl.options[selectEl.selectedIndex];
  labelEl.textContent = selectedOpt ? selectedOpt.textContent : '';

  const optionBtns = Array.from(selectEl.options).map((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      opt.value === selectEl.value
        ? 'custom-select-option is-selected'
        : 'custom-select-option';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', opt.value === selectEl.value ? 'true' : 'false');
    if (opt.dataset?.desc) {
      const textWrap = document.createElement('span');
      textWrap.className = 'custom-select-option-text';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'custom-select-option-title';
      titleSpan.textContent = opt.textContent;
      const descSpan = document.createElement('small');
      descSpan.className = 'custom-select-option-desc';
      descSpan.textContent = opt.dataset.desc;
      textWrap.append(titleSpan, descSpan);
      btn.appendChild(textWrap);
    } else {
      btn.textContent = opt.textContent;
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      AudioFX.playClick();
      if (selectEl.value !== opt.value) {
        selectEl.value = opt.value;
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      wrapper.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
      syncCustomSelect(selectEl);
    });
    return btn;
  });

  menuEl.replaceChildren(...optionBtns);
}

function initCustomSelects() {
  const selects = document.querySelectorAll('select.select-field');
  selects.forEach((selectEl) => {
    if (customSelectMap.has(selectEl)) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    const labelEl = document.createElement('span');
    labelEl.className = 'custom-select-label';

    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('class', 'custom-select-chevron');
    chevron.setAttribute('viewBox', '0 0 24 24');
    chevron.setAttribute('fill', 'none');
    chevron.setAttribute('stroke', 'currentColor');
    chevron.setAttribute('stroke-width', '2.2');
    chevron.setAttribute('stroke-linecap', 'round');
    chevron.setAttribute('stroke-linejoin', 'round');
    chevron.setAttribute('aria-hidden', 'true');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    poly.setAttribute('points', '6 9 12 15 18 9');
    chevron.appendChild(poly);

    trigger.append(labelEl, chevron);

    const menuEl = document.createElement('div');
    menuEl.className = 'custom-select-menu';
    menuEl.setAttribute('role', 'listbox');

    wrapper.append(trigger, menuEl);
    selectEl.classList.add('select-native-hidden');
    selectEl.insertAdjacentElement('afterend', wrapper);

    customSelectMap.set(selectEl, { wrapper, trigger, labelEl, menuEl });
    syncCustomSelect(selectEl);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (trigger.disabled) return;
      AudioFX.playClick();
      const willOpen = !wrapper.classList.contains('is-open');
      document.querySelectorAll('.custom-select.is-open').forEach((other) => {
        if (other !== wrapper) {
          other.classList.remove('is-open');
          other.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
        }
      });
      wrapper.classList.toggle('is-open', willOpen);
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    selectEl.addEventListener('change', () => syncCustomSelect(selectEl));

    const observer = new MutationObserver(() => syncCustomSelect(selectEl));
    observer.observe(selectEl, {
      childList: true,
      attributes: true,
      attributeFilter: ['disabled']
    });
  });

  document.addEventListener('click', () => {
    document.querySelectorAll('.custom-select.is-open').forEach((openEl) => {
      openEl.classList.remove('is-open');
      openEl.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.custom-select.is-open').forEach((openEl) => {
        openEl.classList.remove('is-open');
        openEl.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
      });
    }
  });
}

function syncRoundOptionsForMode(selectEl, customInputEl, mode, currentVal = null) {
  if (!selectEl) return;
  const isComplete = mode === 'complete';
  const targetPresets = isComplete ? [3, 6, 9] : [5, 10, 15];
  const currentFirst = Number(selectEl.options[0]?.value);
  const needsRebuild = currentFirst !== targetPresets[0];

  const prevValue = currentVal ?? selectEl.value;
  if (needsRebuild) {
    const unit = isComplete ? 'rondas' : 'preguntas';
    selectEl.replaceChildren(
      ...targetPresets.map((n) => {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = `${n} ${unit}`;
        return opt;
      }),
      (() => {
        const opt = document.createElement('option');
        opt.value = 'custom';
        opt.textContent = isComplete ? 'Personalizado (múltiplo de 3)' : 'Personalizado';
        return opt;
      })()
    );
  }

  if (customInputEl) {
    customInputEl.min = isComplete ? '3' : '1';
    customInputEl.step = isComplete ? '3' : '1';
    customInputEl.placeholder = 'Ej. 12';
  }

  if (currentVal !== null) {
    if (targetPresets.includes(Number(currentVal))) {
      selectEl.value = String(currentVal);
      customInputEl?.classList.add('hidden');
    } else {
      selectEl.value = 'custom';
      customInputEl?.classList.remove('hidden');
      if (customInputEl && document.activeElement !== customInputEl) {
        customInputEl.value = String(currentVal);
      }
    }
  } else if (needsRebuild) {
    if (prevValue === 'custom') {
      selectEl.value = 'custom';
      if (customInputEl && customInputEl.value) {
        customInputEl.value = String(
          isComplete
            ? normalizeCompleteRounds(customInputEl.value)
            : Math.max(1, Math.floor(Number(customInputEl.value) || 10))
        );
      }
    } else {
      selectEl.value = String(isComplete ? 3 : 10);
      customInputEl?.classList.add('hidden');
    }
  }
  syncCustomSelect(selectEl);
}

function renderWaitingView(room) {
  const myUid = GameEngine.getCurrentUid();
  const isHost = room.isLocal ? true : room.hostUid === myUid;
  const isSpectator = Boolean(room.spectators?.[myUid]);
  const order = room.playerOrder || [];
  const spectatorCount = Object.keys(room.spectators || {}).length;

  dom.waitingRoomCode.textContent = room.roomId;
  dom.waitingDeckCount.textContent = String((room.deck || []).length);

  if (room.allowSpectators) {
    dom.waitingSpectatorsInfo.classList.remove('hidden');
    dom.waitingSpectatorsInfo.textContent = isSpectator
      ? `Votantes en sala: ${spectatorCount} · Entraste como votante`
      : `Votantes permitidos · Conectados: ${spectatorCount}`;
  } else {
    dom.waitingSpectatorsInfo.classList.add('hidden');
  }

  // Lista de votantes con opción de expulsar para el anfitrión
  if (isHost && spectatorCount > 0) {
    dom.waitingVotersList.classList.remove('hidden');
    const voterChips = Object.values(room.spectators || {}).map((sp) => {
      const chip = document.createElement('span');
      chip.className = 'voter-chip';

      const vName = document.createElement('span');
      vName.textContent = sp.name;

      const kickBtn = document.createElement('button');
      kickBtn.type = 'button';
      kickBtn.className = 'voter-kick-x';
      kickBtn.title = `Eliminar a ${sp.name}`;
      kickBtn.textContent = '×';
      kickBtn.addEventListener('click', async () => {
        AudioFX.playClick();
        try {
          await GameEngine.kickParticipant(room.roomId, sp.uid);
          showToast(`${sp.name} fue eliminado de la sala`, 'info');
        } catch (err) {
          AudioFX.playError();
          showToast(err.message, 'error');
        }
      });

      chip.append(vName, kickBtn);
      return chip;
    });
    dom.waitingVotersList.replaceChildren(...voterChips);
  } else {
    dom.waitingVotersList.classList.add('hidden');
  }

  // Solo el anfitrión ve la configuración de la partida y el gestor de mazo
  dom.waitingHostConfig.classList.toggle('hidden', !isHost);
  dom.waitingDeckCard.classList.toggle('hidden', !isHost);
  dom.waitingLayout.classList.toggle('single-column', !isHost);
  dom.btnStartGame.classList.toggle('hidden', !isHost);

  if (order.length > state.lastPlayerCount && state.lastPlayerCount > 0) {
    AudioFX.playDeal();
  }
  state.lastPlayerCount = order.length;

  // Renderizar 3 asientos
  const seatNodes = [];
  for (let i = 0; i < 3; i++) {
    const pUid = order[i];
    const player = pUid ? room.players[pUid] : null;

    const seat = document.createElement('div');
    seat.className = player ? 'bar-seat occupied seat-occupied' : 'bar-seat';

    const avatar = document.createElement('div');
    avatar.className = 'seat-avatar';
    avatar.textContent = player ? String(i + 1) : '-';

    const name = document.createElement('div');
    name.className = 'seat-name';
    name.textContent = player ? player.name : `Asiento ${i + 1}`;

    const badge = document.createElement('span');
    if (player && player.uid === room.hostUid) {
      badge.className = 'seat-badge host';
      badge.textContent = 'Anfitrión';
    } else if (player) {
      badge.className = 'seat-badge';
      badge.textContent = player.uid === myUid ? 'Tú' : 'Listo';
    } else {
      badge.className = 'seat-badge';
      badge.textContent = 'Vacío';
    }

    seat.append(avatar, name, badge);

    if (isHost && player && player.uid !== room.hostUid) {
      const kickBtn = document.createElement('button');
      kickBtn.type = 'button';
      kickBtn.className = 'seat-kick-btn';
      kickBtn.setAttribute('aria-label', `Expulsar a ${player.name}`);
      kickBtn.title = `Expulsar a ${player.name}`;
      kickBtn.textContent = 'X';
      kickBtn.addEventListener('click', async () => {
        AudioFX.playClick();
        try {
          await GameEngine.kickParticipant(room.roomId, player.uid);
          showToast(`${player.name} fue eliminado de la sala`, 'info');
        } catch (err) {
          AudioFX.playError();
          showToast(err.message, 'error');
        }
      });
      seat.appendChild(kickBtn);
    }

    seatNodes.push(seat);
  }
  dom.waitingSeats.replaceChildren(...seatNodes);

  // Configuración de partida (solo host)
  const gameMode = room.gameMode || 'classic';
  const deckLen = Math.max(1, (room.deck || []).length);
  const currentRounds =
    gameMode === 'complete'
      ? normalizeCompleteRounds(room.totalRounds || 3, deckLen)
      : Math.min(room.totalRounds || 10, deckLen);
  dom.inputCustomRounds.max = String(deckLen);
  syncRoundOptionsForMode(dom.selectTotalRounds, dom.inputCustomRounds, gameMode, currentRounds);
  if (dom.selectDebateDuration) {
    dom.selectDebateDuration.value = '60';
    dom.selectDebateDuration.disabled = !isHost;
    syncCustomSelect(dom.selectDebateDuration);
  }
  dom.chkAllowSpectators.checked = Boolean(room.allowSpectators);
  if (dom.selectGameMode) dom.selectGameMode.value = gameMode;
  dom.selectTotalRounds.disabled = !isHost;
  dom.inputCustomRounds.disabled = !isHost;
  dom.chkAllowSpectators.disabled = !isHost;
  if (dom.selectGameMode) dom.selectGameMode.disabled = !isHost;
  syncCustomSelect(dom.selectTotalRounds);
  if (dom.selectGameMode) syncCustomSelect(dom.selectGameMode);

  const readyToStart = order.length === 3 && (room.deck || []).length >= 5;
  dom.btnStartGame.disabled = !isHost || !readyToStart;
  if (order.length < 3) {
    dom.btnStartGame.textContent = `Esperando jugadores · ${order.length}/3`;
  } else {
    dom.btnStartGame.textContent = 'Reunir personajes';
  }
}

function renderGameView(room) {
  const isLocal = Boolean(room.isLocal);
  const order = room.playerOrder || [];
  const myUid = isLocal
    ? room.players?.[state.localActivePlayerUid]
      ? state.localActivePlayerUid
      : order[0]
    : GameEngine.getCurrentUid();
  const isHost = isLocal ? true : room.hostUid === myUid;
  const isSpectator = isLocal ? false : Boolean(room.spectators?.[myUid]);
  const deck = room.deck || [];
  const remainingCards = deck.filter((c) => !c.used).length;

  const isQuickMode = room.gameMode === 'quick';
  const isCompleteMode = room.gameMode === 'complete';
  const isShipMode = room.gameMode === 'ship';
  const isDignityMode = room.gameMode === 'dignity';
  const isBombMode = room.gameMode === 'bomb';

  if (dom.localPlayerSwitcher) {
    const showSwitcher =
      isLocal &&
      !isCompleteMode &&
      !isQuickMode &&
      !isShipMode &&
      !isDignityMode &&
      !isBombMode;
    dom.localPlayerSwitcher.classList.toggle('hidden', !showSwitcher);
    if (showSwitcher) {
      const switchBtns = order.map((uid) => {
        const p = room.players[uid];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          uid === myUid ? 'local-switch-btn active' : 'local-switch-btn';
        btn.textContent = p?.name || 'Jugador';
        btn.addEventListener('click', () => {
          AudioFX.playClick();
          state.localActivePlayerUid = uid;
          renderGameView(state.roomData);
        });
        return btn;
      });
      dom.localPlayerSwitcher.replaceChildren(...switchBtns);
    }
  }
  const totalQ =
    isCompleteMode || isShipMode || isDignityMode || isBombMode
      ? room.totalRounds || (isCompleteMode ? 3 : 10)
      : Math.min(room.totalRounds || 10, deck.length || 10);
  dom.hudRoundLabel.textContent = isSpectator
    ? `${isCompleteMode ? 'Ronda' : 'Pregunta'} ${room.round} de ${totalQ} · Votante`
    : `${isCompleteMode ? 'Ronda' : 'Pregunta'} ${room.round} de ${totalQ}`;
  dom.gameDeckRemaining.textContent = String(remainingCards);
  dom.btnOpenDeckGame.classList.toggle('hidden', isSpectator);

  const hideRoleCard =
    isSpectator || isQuickMode || isShipMode || isDignityMode || isBombMode;
  dom.roleCardScene.classList.toggle('hidden', hideRoleCard);
  dom.stageGrid.classList.toggle('spectator-mode', hideRoleCard);

  const phaseLabels = {
    dealing: 'Repartiendo Roles',
    premise: 'Premisa en Mesa',
    writing: 'Escribir Respuesta',
    debate: 'Debate en la Barra',
    voting: 'Votación Secreta',
    verdict: 'Veredicto'
  };
  dom.hudPhaseBadge.textContent = phaseLabels[room.phase] || room.phase;

  // Marcador superior con animación al subir puntos
  const scoreChips = order.map((uid) => {
    const p = room.players[uid];
    const currentScore = p.score || 0;
    const prevScore = state.lastScores[uid];
    const gained = typeof prevScore === 'number' && currentScore > prevScore;
    state.lastScores[uid] = currentScore;

    const chip = document.createElement('div');
    chip.className = uid === myUid ? 'score-chip is-me' : 'score-chip';
    if (gained) chip.classList.add('score-pop');

    const nameSpan = document.createElement('span');
    nameSpan.textContent = p.name;

    const ptsSpan = document.createElement('span');
    ptsSpan.className = 'score-chip-pts';
    ptsSpan.textContent = String(currentScore);

    chip.append(nameSpan, ptsSpan);
    return chip;
  });
  dom.hudScoreboard.replaceChildren(...scoreChips);

  // Tu carta de rol (o tabla directa de roles en modo Completar)
  const myPlayer = room.players[myUid];

  if (isCompleteMode) {
    dom.myRoleFront.dataset.role = 'icono';
    dom.myRoleFront.dataset.stance = 'premisa';
    if (dom.myRoleCategory) dom.myRoleCategory.textContent = 'Modo Completar';
    if (dom.myRoleStance) {
      dom.myRoleStance.classList.add('hidden');
    }
    dom.myRoleTitle.textContent = 'Roles de esta Ronda';
    const orderSummary = (room.storyOrder || [])
      .map((sUid, idx) => {
        const pName = room.players?.[sUid]?.name || 'Jugador';
        const rLabel = STORY_ROLES[room.players?.[sUid]?.storyRole]?.label || '-';
        return `${idx + 1}. ${rLabel} — ${pName}`;
      })
      .join('\n');
    if (dom.myRoleBio) {
      dom.myRoleBio.textContent = orderSummary || 'Asignando roles de la historia...';
    }
    if (dom.myRoleContext) dom.myRoleContext.classList.add('hidden');
    dom.myRoleFocus.textContent = '';
  } else if (!isQuickMode && !isShipMode && !isDignityMode && !isBombMode) {
    const myRole = myPlayer?.roleId ? CHARACTERS[myPlayer.roleId] : null;
    const myStanceId = myPlayer?.stanceId || 'favor';
    const myStance = DEBATE_ROLES[myStanceId];
    if (myRole) {
      const cat = CHARACTER_CATEGORIES[myRole.category];
      dom.myRoleFront.dataset.role = myRole.category || myRole.id;
      dom.myRoleFront.dataset.stance = myStanceId;
      if (dom.myRoleCategory) {
        dom.myRoleCategory.textContent = cat ? cat.label : 'Tu Personaje';
      }
      if (dom.myRoleStance) {
        dom.myRoleStance.textContent = myStance ? myStance.label : '-';
        dom.myRoleStance.className = `stance-badge stance-${myStanceId}`;
      }
      dom.myRoleTitle.textContent = myRole.title;
      if (dom.myRoleBio) {
        dom.myRoleBio.textContent = myRole.bio || myRole.subtitle || '';
      }
      const legend = getRoleLegend(myRole, myStanceId, room.currentPremise);
      if (dom.myRoleContext) {
        if (room.phase !== 'dealing' && legend.context) {
          dom.myRoleContext.textContent = `Contexto: ${legend.context}`;
          dom.myRoleContext.classList.remove('hidden');
        } else {
          dom.myRoleContext.classList.add('hidden');
        }
      }
      dom.myRoleFocus.textContent = legend.acting;
    }
  }

  // Tarjetas de los 3 jugadores en mesa
  const tableCards = order.map((uid) => {
    const p = room.players[uid];
    const role = p.roleId ? CHARACTERS[p.roleId] : null;
    const stanceId = p.stanceId || null;
    const stance = stanceId ? DEBATE_ROLES[stanceId] : null;
    const storyRole = p.storyRole ? STORY_ROLES[p.storyRole] : null;
    const card = document.createElement('article');
    card.className = `table-player-card ${
      isCompleteMode ? 'role-icono' : role ? `role-${role.category || role.id}` : ''
    }`;

    if (room.phase === 'verdict' && room.lastRoundWinner === uid) {
      card.classList.add('winner-highlight');
    }

    const head = document.createElement('div');
    head.className = 'table-player-head';

    const pName = document.createElement('span');
    pName.className = 'table-player-name';
    pName.textContent = !isLocal && uid === myUid ? `${p.name} · Tú` : p.name;

    const pPts = document.createElement('span');
    pPts.className = 'score-chip-pts';
    pPts.textContent = `${p.score || 0} pts`;

    head.append(pName, pPts);

    const pRoleRow = document.createElement('div');
    pRoleRow.className = 'table-player-role-row';

    const pRole = document.createElement('div');
    pRole.className = 'table-player-role';
    pRole.textContent = isCompleteMode
      ? storyRole?.label || '-'
      : isQuickMode
        ? 'Respuesta libre'
        : isBombMode
          ? 'El peor desenlace'
          : isShipMode
            ? room.phase === 'debate' || room.phase === 'voting' || room.phase === 'verdict'
              ? p.shipSecret || '-'
              : 'Secreto oculto...'
            : isDignityMode
              ? 'Valores reales'
              : room.phase === 'dealing'
                ? 'Identidad oculta...'
                : role
                  ? role.title
                  : '-';

    pRoleRow.appendChild(pRole);

    if (
      !isCompleteMode &&
      !isQuickMode &&
      !isShipMode &&
      !isDignityMode &&
      !isBombMode &&
      room.phase !== 'dealing' &&
      stance
    ) {
      const pStance = document.createElement('span');
      pStance.className = `stance-badge stance-${stanceId}`;
      pStance.textContent = stance.label;
      pRoleRow.appendChild(pStance);
    }

    card.append(head, pRoleRow);
    return card;
  });
  dom.tablePlayersGrid.replaceChildren(...tableCards);

  // Premisa e instrucciones
  if (room.phase === 'intro') {
    dom.premiseText.textContent = 'Preparando la mesa...';
    dom.phaseInstruction.textContent = 'Lee cómo se juega este modo y cierra el aviso.';
    dom.btnGoVoting.classList.add('hidden');
  } else if (room.phase === 'dealing') {
    dom.premiseText.textContent = isCompleteMode
      ? 'Asignando roles de la historia...'
      : isQuickMode
        ? 'Preparando la pregunta...'
        : isBombMode
          ? 'Preparando situación comprometedora...'
          : isShipMode
            ? 'Repartiendo secretos funables...'
            : isDignityMode
              ? 'Preparando pregunta incómoda...'
              : 'Barajando personalidades históricas...';
    dom.phaseInstruction.textContent = isCompleteMode
      ? 'Revisa quién abre, quién suma y quién remata.'
      : isQuickMode
        ? 'Prepárate para escribir tu mejor ocurrencia.'
        : isBombMode
          ? 'Inventa el peor giro o desenlace posible.'
          : isShipMode
            ? 'Prepárate para leer tu secreto y traicionar a tus amigos.'
            : isDignityMode
              ? 'Responde con tus valores reales: ¿serías capaz o no?'
              : 'Prepárate para defender lo indefendible.';
    dom.btnGoVoting.classList.add('hidden');
  } else {
    dom.premiseText.textContent = room.currentPremise?.text || '';
  }

  // Botón de penalización disponible para los 3 jugadores en premisa/debate sin acusación activa
  if (dom.btnOpenPenalty) {
    const canAccuse =
      !isSpectator &&
      (room.phase === 'premise' || room.phase === 'debate') &&
      !room.accusation?.active;
    dom.btnOpenPenalty.classList.toggle('hidden', !canAccuse);
  }

  // Manejar transiciones de fase (animaciones + timers + pausa por acusación)
  const phaseKey = `${room.round}_${room.phase}_${room.storyTurnIdx || 0}_${room.localSecrets?.readerIdx || 0}_${Boolean(room.localSecrets?.ready)}_${Boolean(room.accusation?.active)}_${room.phaseEndsAt || 0}`;
  if (state.lastPhaseKey !== phaseKey) {
    state.lastPhaseKey = phaseKey;
    clearTimers();
    if (!room.accusation?.active) {
      onPhaseEntered(room, isHost);
    }
  }

  // Renderizado continuo del panel de acción en writing / voting / verdict
  renderActionPanel(room);

  // Alarma de acusación y resultado
  renderAccusationOverlay(room);

  // Ventana breve de explicación del modo al iniciar partida
  renderModeIntroOverlay(room);
}

function onPhaseEntered(room, isHost) {
  dom.timerContainer.classList.add('hidden');
  dom.btnGoVoting.classList.add('hidden');
  dom.premiseCard?.classList.remove('urgent');

  if (room.phase === 'intro') {
    dom.premiseText.textContent = 'Preparando la mesa...';
    dom.phaseInstruction.textContent = 'Lee cómo se juega este modo y cierra el aviso.';
    return;
  }

  if (room.phase === 'dealing') {
    state.lastVotesCount = 0;
    const mode = room.gameMode || 'classic';
    if (
      mode === 'complete' ||
      mode === 'quick' ||
      mode === 'ship' ||
      mode === 'dignity' ||
      mode === 'bomb'
    ) {
      dom.myRoleCard3d.classList.remove('animate-deal-shake');
      dom.myRoleCard3d.classList.add('is-flipped');
      AudioFX.playDeal();
    } else {
      dom.myRoleCard3d.classList.remove('is-flipped');
      dom.myRoleFront.classList.remove('role-shine');
      dom.myRoleCard3d.classList.add('animate-deal-shake');
      AudioFX.playDeal();

      setTimeout(() => {
        dom.myRoleCard3d.classList.remove('animate-deal-shake');
        dom.myRoleCard3d.classList.add('is-flipped');
        dom.myRoleFront.classList.add('role-shine');
        AudioFX.playCardFlip();
      }, 1000);
    }

    if (isHost) {
      const premiseDuration =
        mode === 'quick'
          ? 10000
          : mode === 'ship'
            ? null
            : 5000;
      const dealWait =
        mode === 'complete' ||
        mode === 'quick' ||
        mode === 'ship' ||
        mode === 'dignity' ||
        mode === 'bomb'
          ? 2000
          : 4000;
      state.hostPhaseTimeout = setTimeout(() => {
        if (room.isLocal) {
          LocalEngine.advancePhase('dealing', 'premise', premiseDuration);
        } else {
          GameEngine.advancePhase(room.roomId, 'dealing', 'premise', premiseDuration);
        }
      }, dealWait);
    }
    return;
  }

  dom.myRoleCard3d.classList.add('is-flipped');

  if (room.phase === 'premise') {
    const premiseAnimKey = `${room.round}_premise`;
    if (state.lastPremiseAnimKey !== premiseAnimKey) {
      state.lastPremiseAnimKey = premiseAnimKey;
      dom.premiseText.classList.remove('animate-premise-drop');
      void dom.premiseText.offsetWidth;
      dom.premiseText.classList.add('animate-premise-drop');
      AudioFX.playDeal();
    }
    const mode = room.gameMode || 'classic';
    dom.phaseInstruction.textContent =
      mode === 'quick'
        ? 'Lee la pregunta (10s)...'
        : mode === 'complete'
          ? 'Lee el contexto de la historia (5s)...'
          : mode === 'bomb'
            ? 'Lee la situación comprometedora (5s)...'
            : mode === 'dignity'
              ? 'Lee la pregunta y piensa con tus valores reales (5s)...'
              : mode === 'ship'
                ? 'Lee tu secreto en privado y toca Continuar.'
                : 'Lee la premisa y asume tu papel.';

    if (mode === 'quick' || mode === 'complete' || mode === 'bomb' || mode === 'dignity') {
      const waitSecs = mode === 'quick' ? 10 : 5;
      const targetNext = mode === 'dignity' ? 'voting' : 'writing';
      const nextDuration = mode === 'dignity' || room.isLocal ? null : 20000;
      if (room.phaseEndsAt) {
        dom.timerContainer.classList.remove('hidden');
        startCountdownTimer(waitSecs, room.phaseEndsAt, () => {
          if (isHost) {
            if (room.isLocal) {
              LocalEngine.advancePhase('premise', targetNext, null);
            } else {
              GameEngine.advancePhase(room.roomId, 'premise', targetNext, nextDuration);
            }
          }
        });
      }
    } else if (mode === 'ship') {
      // Espera a que los jugadores lean y salten su secreto manualmente
    } else if (isHost) {
      const remaining = room.phaseEndsAt
        ? Math.max(500, room.phaseEndsAt - Date.now())
        : 5000;
      state.hostPhaseTimeout = setTimeout(() => {
        const durationMs =
          room.debateDuration > 0 ? room.debateDuration * 1000 : null;
        if (room.isLocal) {
          LocalEngine.advancePhase('premise', 'debate', durationMs);
        } else {
          GameEngine.advancePhase(room.roomId, 'premise', 'debate', durationMs);
        }
      }, remaining);
    }
    return;
  }

  if (room.phase === 'writing') {
    const mode = room.gameMode || 'classic';
    dom.phaseInstruction.textContent =
      mode === 'complete'
        ? 'Armen la mini-historia por turnos (20s cada uno).'
        : 'Escribe tu respuesta corta (20s).';
    if (!room.isLocal && room.phaseEndsAt) {
      dom.timerContainer.classList.remove('hidden');
      startCountdownTimer(20, room.phaseEndsAt, async () => {
        const inputEl = document.getElementById('write-answer-input');
        const myUid = GameEngine.getCurrentUid();
        if (mode === 'complete') {
          const activeUid = room.storyOrder?.[room.storyTurnIdx || 0];
          if (myUid === activeUid && !room.answers?.[activeUid]) {
            try {
              await GameEngine.submitAnswer(room.roomId, inputEl?.value || '', true);
            } catch {
              // Ignorar
            }
          } else if (isHost && activeUid && !room.answers?.[activeUid]) {
            try {
              await GameEngine.submitAnswer(room.roomId, '', true);
            } catch {
              // Ignorar
            }
          }
          return;
        }
        if (myUid && room.players?.[myUid] && !room.answers?.[myUid]) {
          try {
            await GameEngine.submitAnswer(room.roomId, inputEl?.value || '');
          } catch {
            // Ignorar si ya cerró
          }
        }
        if (isHost) {
          GameEngine.advancePhase(room.roomId, 'writing', 'voting', null);
        }
      });
    }
    return;
  }

  if (room.phase === 'debate') {
    const mode = room.gameMode || 'classic';
    dom.phaseInstruction.textContent =
      mode === 'bomb'
        ? '¡Defiendan en voz alta la excusa que les tocó como si fuera suya!'
        : mode === 'ship'
          ? '¡30s de caos! Defiéndete, acusa y haz alianzas para sobrevivir.'
          : '¡Debatan! Ataca las hipocresías de los demás.';
    if (isHost) {
      dom.btnGoVoting.classList.remove('hidden');
    }

    const debateSecs = mode === 'ship' ? 30 : room.debateDuration;
    if (debateSecs > 0 && room.phaseEndsAt) {
      dom.timerContainer.classList.remove('hidden');
      startCountdownTimer(debateSecs, room.phaseEndsAt, () => {
        if (isHost) {
          if (room.isLocal) {
            LocalEngine.advancePhase('debate', 'voting', null);
          } else {
            GameEngine.advancePhase(room.roomId, 'debate', 'voting', null);
          }
        }
      });
    }
    return;
  }

  if (room.phase === 'voting') {
    state.lastVotesCount = Object.keys(room.votes || {}).length;
    dom.phaseInstruction.textContent = 'Vota en secreto por quien mejor defendió su papel.';
    AudioFX.playVotingBell();
    return;
  }

  if (room.phase === 'verdict') {
    dom.phaseInstruction.textContent = 'Veredicto de la ronda';
    dom.actionPanel.classList.remove('shake-tie', 'modal-voted-flash');
    if (room.lastRoundWinner) {
      AudioFX.playWinChord();
      celebrateBurst(40);
    } else {
      AudioFX.playError();
      void dom.actionPanel.offsetWidth;
      dom.actionPanel.classList.add('shake-tie');
    }
  }
}

function startCountdownTimer(totalSeconds, endsAt, onComplete) {
  const update = () => {
    const remainingMs = Math.max(0, endsAt - Date.now());
    const secs = Math.ceil(remainingMs / 1000);
    dom.timerSeconds.textContent = String(secs);

    const ratio = Math.max(0, Math.min(1, remainingMs / (totalSeconds * 1000)));
    dom.timerProgressCircle.style.strokeDashoffset = String(
      CIRCUMFERENCE * (1 - ratio)
    );

    const isUrgent = secs <= 10 && secs > 0;
    dom.timerProgressCircle.classList.toggle('urgent', isUrgent);
    dom.timerSvgBox.classList.toggle('timer-urgent', isUrgent);
    dom.premiseCard?.classList.toggle('urgent', isUrgent);

    if (secs <= 5 && secs > 0 && state.lastTickSecond !== secs) {
      state.lastTickSecond = secs;
      AudioFX.playTick(secs <= 3);
      if (secs === 5) AudioFX.vibrate([50, 50, 100]);
    }

    if (remainingMs <= 0) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
      onComplete();
    }
  };

  update();
  state.timerInterval = setInterval(update, 250);
}

function renderActionPanel(room) {
  const isLocal = Boolean(room.isLocal);
  const myUid = isLocal ? room.hostUid : GameEngine.getCurrentUid();
  const isHost = isLocal ? true : room.hostUid === myUid;
  const isSpectator = isLocal ? false : Boolean(room.spectators?.[myUid]);

  const showShipPremise = room.phase === 'premise' && room.gameMode === 'ship';
  if (
    !showShipPremise &&
    room.phase !== 'writing' &&
    room.phase !== 'voting' &&
    room.phase !== 'verdict'
  ) {
    hideModal(dom.modalAction);
    state.lastWritePanelKey = null;
    state.writePanelInterval && clearInterval(state.writePanelInterval);
    state.writePanelInterval = null;
    return;
  }

  showModal(dom.modalAction);

  if (showShipPremise) {
    if (isLocal) {
      const order = room.playerOrder || [];
      const ls = room.localSecrets || { readerIdx: 0, ready: false };
      const readerUid = order[ls.readerIdx];
      const reader = readerUid ? room.players?.[readerUid] : null;

      const title = document.createElement('h3');
      title.id = 'modal-action-title';
      title.className = 'modal-title';

      const sub = document.createElement('p');
      sub.className = 'hero-subtitle';

      if (!ls.ready) {
        title.textContent = `Secreto de ${reader?.name || 'Jugador'}`;
        sub.textContent = `Pásale el teléfono a ${reader?.name || 'este jugador'} para que lea su secreto en privado (${ls.readerIdx + 1}/3).`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-full';
        btn.textContent = 'Ver mi secreto';
        btn.addEventListener('click', () => {
          AudioFX.playClick();
          LocalEngine.setLocalSecretReady();
        });
        dom.actionPanel.replaceChildren(title, sub, btn);
        return;
      }

      title.textContent = `Tu secreto (${reader?.name || 'Jugador'})`;
      sub.textContent = room.currentPremise?.text || '';

      const secretCard = document.createElement('div');
      secretCard.className = 'story-preview-card';
      const secretP = document.createElement('p');
      secretP.className = 'story-preview-full';
      secretP.textContent = reader?.shipSecret || '-';
      secretCard.appendChild(secretP);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-full';
      btn.textContent =
        ls.readerIdx + 1 >= order.length ? 'Revelar todos (30s de caos)' : 'Continuar';
      btn.addEventListener('click', () => {
        AudioFX.playClick();
        LocalEngine.advanceLocalSecretReader();
      });

      dom.actionPanel.replaceChildren(title, sub, secretCard, btn);
      return;
    }

    const mySecret = room.players?.[myUid]?.shipSecret;
    const readyMap = room.shipSecretsReady || {};
    const readyCount = Object.keys(readyMap).length;
    const totalPlayers = (room.playerOrder || []).length;
    const iAmReady = Boolean(readyMap[myUid]);

    const title = document.createElement('h3');
    title.id = 'modal-action-title';
    title.className = 'modal-title';
    title.textContent = isSpectator
      ? `Los jugadores leen sus secretos (${readyCount}/${totalPlayers})...`
      : 'Tu secreto en esta ronda';

    const sub = document.createElement('p');
    sub.className = 'hero-subtitle';
    sub.textContent = room.currentPremise?.text || '';

    const nodes = [title, sub];
    if (!isSpectator && mySecret) {
      const secretCard = document.createElement('div');
      secretCard.className = 'story-preview-card';
      const secretP = document.createElement('p');
      secretP.className = 'story-preview-full';
      secretP.textContent = mySecret;
      secretCard.appendChild(secretP);
      nodes.push(secretCard);

      const readyBtn = document.createElement('button');
      readyBtn.type = 'button';
      readyBtn.className = 'btn btn-primary btn-full';
      readyBtn.disabled = iAmReady;
      readyBtn.textContent = iAmReady
        ? `Listo · Esperando a los demás (${readyCount}/${totalPlayers})`
        : `Continuar (${readyCount}/${totalPlayers})`;
      readyBtn.addEventListener('click', async () => {
        readyBtn.disabled = true;
        try {
          AudioFX.playClick();
          await GameEngine.dismissShipSecret(room.roomId);
        } catch (err) {
          readyBtn.disabled = false;
          showToast(err.message, 'error');
        }
      });
      nodes.push(readyBtn);
    }
    dom.actionPanel.replaceChildren(...nodes);
    return;
  }

  if (room.phase === 'writing') {
    const mode = room.gameMode || 'classic';
    const isComplete = mode === 'complete';
    const order = isComplete ? room.storyOrder || [] : room.playerOrder || [];
    const answers = room.answers || {};
    const answeredCount = Object.keys(answers).length;

    const buildStorySoFar = () => {
      const storyBox = document.createElement('div');
      storyBox.className = 'story-preview-card';
      const promptEl = document.createElement('p');
      promptEl.className = 'form-label';
      promptEl.textContent = `Contexto: ${room.currentPremise?.text || ''}`;
      storyBox.appendChild(promptEl);

      (room.storyOrder || []).forEach((sUid) => {
        if (!answers[sUid]) return;
        const pRole = STORY_ROLES[room.players?.[sUid]?.storyRole];
        const line = document.createElement('p');
        line.className = 'story-preview-line';
        const tag = document.createElement('strong');
        tag.textContent = `${pRole?.label || 'Parte'}: `;
        const txt = document.createTextNode(answers[sUid]);
        line.append(tag, txt);
        storyBox.appendChild(line);
      });
      return storyBox;
    };

    if (isLocal) {
      const lw = room.localWriting || { writerIdx: 0, ready: false };
      const writerUid = order[lw.writerIdx];
      const writer = room.players[writerUid];
      const sRole = isComplete ? STORY_ROLES[writer?.storyRole] : null;
      const panelKey = `${room.round}_writing_local_${mode}_${lw.writerIdx}_${lw.ready}`;

      if (!lw.ready) {
        if (state.writePanelInterval) {
          clearInterval(state.writePanelInterval);
          state.writePanelInterval = null;
        }
        if (state.lastWritePanelKey === panelKey) return;
        state.lastWritePanelKey = panelKey;

        const title = document.createElement('h3');
        title.id = 'modal-action-title';
        title.className = 'modal-title';
        title.textContent = isComplete
          ? `Turno de ${writer?.name || 'Jugador'} · ${sRole?.label || ''}`
          : `Turno de ${writer?.name || 'Jugador'}`;

        const sub = document.createElement('p');
        sub.className = 'hero-subtitle';
        sub.textContent = isComplete
          ? `Pásale el teléfono a ${writer?.name || 'este jugador'}. El reloj de 20s empieza al tocar Comenzar (${answeredCount}/3 partes).`
          : `¿Listo para escribir tu respuesta? Tendrás 20 segundos (${answeredCount}/3 listos).`;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-full';
        btn.textContent = 'Comenzar (20s)';
        btn.addEventListener('click', () => {
          AudioFX.playClick();
          LocalEngine.setLocalWriteReady();
        });

        dom.actionPanel.replaceChildren(title, sub, btn);
        return;
      }

      if (state.lastWritePanelKey === panelKey) return;
      state.lastWritePanelKey = panelKey;

      const box = document.createElement('div');
      box.className = 'write-answer-box';

      const pill = document.createElement('span');
      pill.className = 'write-timer-pill';
      pill.textContent = '20s';

      const title = document.createElement('h3');
      title.id = 'modal-action-title';
      title.className = 'modal-title';
      title.textContent = isComplete
        ? `${writer?.name}: ${sRole?.label || ''}`
        : `Turno de ${writer?.name || 'Jugador'}`;

      const premiseNote = document.createElement('p');
      premiseNote.className = 'hero-subtitle';
      premiseNote.textContent = isComplete
        ? sRole?.instruction || ''
        : room.currentPremise?.text || '';

      const textarea = document.createElement('textarea');
      textarea.id = 'write-answer-input';
      textarea.className = 'textarea-field';
      textarea.maxLength = 160;
      textarea.placeholder = isComplete
        ? 'Escribe tu parte de la historia...'
        : 'Escribe lo que se te ocurra...';

      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = 'btn btn-primary btn-full';
      submitBtn.textContent = 'Enviar';

      let submitted = false;
      const doSubmit = () => {
        if (submitted) return;
        submitted = true;
        if (state.writePanelInterval) {
          clearInterval(state.writePanelInterval);
          state.writePanelInterval = null;
        }
        AudioFX.playVote();
        LocalEngine.submitAnswer(textarea.value);
      };

      submitBtn.addEventListener('click', doSubmit);
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          doSubmit();
        }
      });

      const endsAt = room.phaseEndsAt || Date.now() + 20000;
      if (state.writePanelInterval) clearInterval(state.writePanelInterval);
      state.writePanelInterval = setInterval(() => {
        const secs = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
        pill.textContent = `${secs}s`;
        if (secs <= 0) {
          doSubmit();
        }
      }, 200);

      box.append(pill, title, premiseNote);
      if (isComplete) box.appendChild(buildStorySoFar());
      box.append(textarea, submitBtn);
      dom.actionPanel.replaceChildren(box);
      textarea.focus();
      return;
    }

    // Multijugador: fase writing (secuencial en complete, paralelo en quick)
    const activeTurnUid = isComplete ? order[room.storyTurnIdx || 0] : null;
    const isMyTurn = isComplete ? myUid === activeTurnUid : Boolean(room.players?.[myUid] && !answers[myUid]);
    const myAnswer = answers[myUid];
    const isPlayer = Boolean(room.players?.[myUid]);
    const panelKey = isComplete
      ? `${room.round}_writing_mp_complete_${room.storyTurnIdx || 0}_${isMyTurn}`
      : `${room.round}_writing_mp_quick_${Boolean(myAnswer)}_${isPlayer}`;

    const counterEl = dom.actionPanel.querySelector('.write-answered-count');
    if (state.lastWritePanelKey === panelKey && counterEl && !isComplete) {
      counterEl.textContent = `${answeredCount}/${order.length} respuestas enviadas...`;
      return;
    }
    if (state.lastWritePanelKey === panelKey && isComplete) {
      return;
    }
    state.lastWritePanelKey = panelKey;

    if (!isPlayer || !isMyTurn) {
      if (state.writePanelInterval) {
        clearInterval(state.writePanelInterval);
        state.writePanelInterval = null;
      }
      const activePlayer = activeTurnUid ? room.players?.[activeTurnUid] : null;
      const activeSRole = activePlayer?.storyRole ? STORY_ROLES[activePlayer.storyRole] : null;

      const title = document.createElement('h3');
      title.id = 'modal-action-title';
      title.className = 'modal-title';
      title.textContent = isComplete
        ? `Turno de ${activePlayer?.name || 'Jugador'} (${activeSRole?.label || ''})`
        : myAnswer
          ? '¡Respuesta enviada!'
          : 'Los jugadores están escribiendo...';

      const sub = document.createElement('p');
      sub.className = 'hero-subtitle write-answered-count';
      sub.textContent = isComplete
        ? `${answeredCount}/3 partes escritas...`
        : `${answeredCount}/${order.length} respuestas enviadas...`;

      const nodes = [title, sub];
      if (isComplete) nodes.push(buildStorySoFar());
      dom.actionPanel.replaceChildren(...nodes);
      return;
    }

    const box = document.createElement('div');
    box.className = 'write-answer-box';

    const pill = document.createElement('span');
    pill.className = 'write-timer-pill';
    pill.textContent = `${Math.max(0, Math.ceil(((room.phaseEndsAt || Date.now()) - Date.now()) / 1000))}s`;

    const mySRole = isComplete ? STORY_ROLES[room.players?.[myUid]?.storyRole] : null;
    const title = document.createElement('h3');
    title.id = 'modal-action-title';
    title.className = 'modal-title';
    title.textContent = isComplete
      ? `Tu turno: ${mySRole?.label || ''}`
      : 'Escribe tu respuesta corta';

    const premiseNote = document.createElement('p');
    premiseNote.className = 'hero-subtitle';
    premiseNote.textContent = isComplete
      ? mySRole?.instruction || ''
      : room.currentPremise?.text || '';

    const countNote = document.createElement('p');
    countNote.className = 'form-label write-answered-count';
    countNote.textContent = isComplete
      ? `Parte ${(room.storyTurnIdx || 0) + 1} de 3`
      : `${answeredCount}/${order.length} respuestas enviadas...`;

    const textarea = document.createElement('textarea');
    textarea.id = 'write-answer-input';
    textarea.className = 'textarea-field';
    textarea.maxLength = 160;
    textarea.placeholder = isComplete
      ? 'Escribe tu parte de la historia...'
      : 'Escribe lo que se te ocurra...';

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'btn btn-primary btn-full';
    submitBtn.textContent = 'Enviar';

    const doSubmit = async () => {
      submitBtn.disabled = true;
      try {
        AudioFX.playVote();
        await GameEngine.submitAnswer(room.roomId, textarea.value);
      } catch (err) {
        submitBtn.disabled = false;
        showToast(err.message, 'error');
      }
    };

    submitBtn.addEventListener('click', doSubmit);
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        doSubmit();
      }
    });

    if (state.writePanelInterval) clearInterval(state.writePanelInterval);
    state.writePanelInterval = setInterval(() => {
      if (!room.phaseEndsAt) return;
      const secs = Math.max(0, Math.ceil((room.phaseEndsAt - Date.now()) / 1000));
      pill.textContent = `${secs}s`;
    }, 200);

    box.append(pill, title, premiseNote, countNote);
    if (isComplete) box.appendChild(buildStorySoFar());
    box.append(textarea, submitBtn);
    dom.actionPanel.replaceChildren(box);
    textarea.focus();
    return;
  }

  state.lastWritePanelKey = null;
  if (state.writePanelInterval) {
    clearInterval(state.writePanelInterval);
    state.writePanelInterval = null;
  }

  if (room.phase === 'voting' && isLocal) {
    const order = room.playerOrder || [];
    const lv = room.localVoting || { voterIdx: 0, ready: false, candidateOrder: [] };
    const votesCount = Object.keys(room.votes || {}).length;

    const progressTrack = document.createElement('div');
    progressTrack.className = 'vote-progress-track';
    const progressFill = document.createElement('div');
    progressFill.className = 'vote-progress-fill';
    const pct = Math.min(100, Math.round((votesCount / order.length) * 100));
    progressFill.style.width = `${pct}%`;
    progressTrack.appendChild(progressFill);

    if (lv.voterIdx >= order.length) {
      const title = document.createElement('h3');
      title.id = 'modal-action-title';
      title.className = 'modal-title';
      title.textContent = '¡Todos los votos están listos!';

      const subtitle = document.createElement('p');
      subtitle.className = 'hero-subtitle';
      subtitle.textContent = 'Reúnanse alrededor de la pantalla para descubrir quién ganó.';

      const revealBtn = document.createElement('button');
      revealBtn.type = 'button';
      revealBtn.className = 'btn btn-primary btn-full';
      revealBtn.textContent = 'Revelar';
      revealBtn.addEventListener('click', () => {
        AudioFX.playClick();
        LocalEngine.revealVerdict();
      });

      dom.actionPanel.replaceChildren(title, subtitle, progressTrack, revealBtn);
      return;
    }

    const voterUid = order[lv.voterIdx];
    const voter = room.players[voterUid];

    if (!lv.ready) {
      const title = document.createElement('h3');
      title.id = 'modal-action-title';
      title.className = 'modal-title';
      title.textContent = `Turno de ${voter?.name || 'Jugador'}`;

      const subtitle = document.createElement('p');
      subtitle.className = 'hero-subtitle';
      subtitle.textContent = `¿Listo para votar? Pasa el teléfono a ${voter?.name || 'este jugador'} (${votesCount}/3 listos).`;

      const readyBtn = document.createElement('button');
      readyBtn.type = 'button';
      readyBtn.className = 'btn btn-primary btn-full';
      readyBtn.textContent = 'Continuar';
      readyBtn.addEventListener('click', () => {
        AudioFX.playClick();
        LocalEngine.setLocalVoteReady();
      });

      dom.actionPanel.replaceChildren(title, subtitle, progressTrack, readyBtn);
      return;
    }

    const title = document.createElement('h3');
    title.id = 'modal-action-title';
    title.className = 'modal-title';
    title.textContent = `Voto secreto de ${voter?.name || 'Jugador'}`;

    const subtitle = document.createElement('p');
    subtitle.className = 'hero-subtitle';
    subtitle.textContent = 'Elige quién defendió mejor su papel (orden aleatorio):';

    const grid = document.createElement('div');
    grid.className = 'vote-options-grid';

    const candidates = (lv.candidateOrder || []).filter((uid) => uid !== voterUid);
    const isWriteVote = room.gameMode === 'quick';
    const isCompleteVote = room.gameMode === 'complete';
    const isShipVote = room.gameMode === 'ship';
    const isDignityVote = room.gameMode === 'dignity';
    const isBombVote = room.gameMode === 'bomb';
    const localVoteNodes = [title, subtitle, progressTrack];

    if (isDignityVote) {
      title.textContent = `${voter?.name || 'Jugador'}: ¿Serías capaz?`;
      subtitle.textContent = 'Responde con tus valores reales (solo Sí o No):';

      const qCard = document.createElement('div');
      qCard.className = 'story-preview-card';
      const qP = document.createElement('p');
      qP.className = 'story-preview-full';
      qP.textContent = room.currentPremise?.text || '';
      qCard.appendChild(qP);
      localVoteNodes.push(qCard);

      [
        { value: 'yes', label: 'Sí, lo haría', hint: '+1 punto (más asqueroso)' },
        { value: 'no', label: 'No, ni loco', hint: '0 puntos' }
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vote-candidate-btn';
        const strong = document.createElement('strong');
        strong.textContent = opt.label;
        const hint = document.createElement('span');
        hint.className = 'form-label';
        hint.textContent = opt.hint;
        btn.append(strong, hint);
        btn.addEventListener('click', () => {
          try {
            AudioFX.playVote();
            LocalEngine.castVote(opt.value);
          } catch (err) {
            AudioFX.playError();
            showToast(err.message, 'error');
          }
        });
        grid.appendChild(btn);
      });

      localVoteNodes.push(grid);
      dom.actionPanel.replaceChildren(...localVoteNodes);
      return;
    }

    if (isCompleteVote) {
      const closerUid = room.storyOrder?.[2];
      const closerName = room.players?.[closerUid]?.name || 'el cierre';
      title.textContent = `${voter?.name || 'Jugador'}: ¿Estuvo buena la historia?`;
      subtitle.textContent = `Si gana el Sí, +1 punto para ${closerName} (Desenlace Malo).`;

      const storyCard = document.createElement('div');
      storyCard.className = 'story-preview-card';
      const p1 = (room.answers?.[room.storyOrder?.[0]] || '...').trimEnd().replace(/,+$/, '');
      const p2 = (room.answers?.[room.storyOrder?.[1]] || '...').trim();
      const p3 = (room.answers?.[room.storyOrder?.[2]] || '...').trim();
      const fullStory = `${p1}, ${p2} ${p3}`;
      const storyP = document.createElement('p');
      storyP.className = 'story-preview-full';
      storyP.textContent = fullStory;
      storyCard.appendChild(storyP);
      localVoteNodes.push(storyCard);

      [
        { value: 'yes', label: 'Sí, valió la pena', hint: `+1 punto para ${closerName}` },
        { value: 'no', label: 'No, estuvo mala', hint: 'Nadie suma punto' }
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vote-candidate-btn';
        const strong = document.createElement('strong');
        strong.textContent = opt.label;
        const hint = document.createElement('span');
        hint.className = 'form-label';
        hint.textContent = opt.hint;
        btn.append(strong, hint);
        btn.addEventListener('click', () => {
          try {
            AudioFX.playVote();
            LocalEngine.castVote(opt.value);
          } catch (err) {
            AudioFX.playError();
            showToast(err.message, 'error');
          }
        });
        grid.appendChild(btn);
      });

      localVoteNodes.push(grid);
      dom.actionPanel.replaceChildren(...localVoteNodes);
      return;
    }

    if (isWriteVote) {
      subtitle.textContent = 'Elige la mejor respuesta (anónimo, orden aleatorio):';
    } else if (isBombVote) {
      subtitle.textContent = '¿Quién dio el peor desenlace? (anónimo, orden aleatorio):';
    } else if (isShipVote) {
      title.textContent = `${voter?.name || 'Jugador'}: ¿A quién dejas morir?`;
      subtitle.textContent = room.currentPremise?.text || 'Elige a quién tirar del barco:';
    }
    candidates.forEach((targetUid) => {
      const targetPlayer = room.players[targetUid];
      const role = targetPlayer?.roleId ? CHARACTERS[targetPlayer.roleId] : null;
      const stance = targetPlayer?.stanceId ? DEBATE_ROLES[targetPlayer.stanceId] : null;
      const sRole = targetPlayer?.storyRole ? STORY_ROLES[targetPlayer.storyRole] : null;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vote-candidate-btn';

      if (isWriteVote || isBombVote) {
        const quoteEl = document.createElement('strong');
        quoteEl.className = 'write-answer-quote';
        quoteEl.textContent = `"${room.answers?.[targetUid] || '(Sin respuesta)'}"`;
        const hintEl = document.createElement('span');
        hintEl.className = 'form-label';
        hintEl.textContent = isBombVote ? 'Elegir este desenlace' : 'Elegir esta respuesta';
        btn.append(quoteEl, hintEl);
      } else {
        const nameEl = document.createElement('strong');
        nameEl.textContent = targetPlayer?.name || 'Jugador';

        const roleEl = document.createElement('span');
        roleEl.className = 'form-label';
        roleEl.textContent = isShipVote
          ? targetPlayer?.shipSecret || ''
          : isCompleteVote
            ? `${sRole?.label || ''} · "${room.answers?.[targetUid] || '...'}"`
            : role
              ? stance
                ? `${role.title} · ${stance.label}`
                : role.title
              : '';

        btn.append(nameEl, roleEl);
      }
      btn.addEventListener('click', () => {
        try {
          AudioFX.playVote();
          LocalEngine.castVote(targetUid);
        } catch (err) {
          AudioFX.playError();
          showToast(err.message, 'error');
        }
      });
      grid.appendChild(btn);
    });

    localVoteNodes.push(grid);
    dom.actionPanel.replaceChildren(...localVoteNodes);
    return;
  }

  if (room.phase === 'voting') {
    const votes = room.votes || {};
    const myVote = votes[myUid];
    const votesCount = Object.keys(votes).length;
    if (votesCount > state.lastVotesCount) {
      AudioFX.playIncomingVote();
    }
    state.lastVotesCount = votesCount;
    const expectedVotes =
      (room.playerOrder || []).length + Object.keys(room.spectators || {}).length;

    const title = document.createElement('h3');
    title.id = 'modal-action-title';
    title.className = 'modal-title';
    title.textContent = myVote
      ? 'Tu voto ha sido sellado'
      : '¿Quién sobrevivió mejor al debate?';

    const subtitle = document.createElement('p');
    subtitle.className = 'hero-subtitle';
    subtitle.textContent = `${votesCount}/${expectedVotes} votos listos...`;

    const progressTrack = document.createElement('div');
    progressTrack.className = 'vote-progress-track';
    const progressFill = document.createElement('div');
    progressFill.className = 'vote-progress-fill';
    const pct = expectedVotes > 0 ? Math.min(100, Math.round((votesCount / expectedVotes) * 100)) : 0;
    progressFill.style.width = `${pct}%`;
    progressTrack.appendChild(progressFill);

    const grid = document.createElement('div');
    grid.className = 'vote-options-grid';

    const isWriteVote = room.gameMode === 'quick';
    const isCompleteVote = room.gameMode === 'complete';
    const isShipVote = room.gameMode === 'ship';
    const isDignityVote = room.gameMode === 'dignity';
    const isBombVote = room.gameMode === 'bomb';
    const mpVoteNodes = [title, subtitle, progressTrack];

    if (isDignityVote) {
      if (!myVote) {
        title.textContent = 'Subasta de Dignidad · ¿Serías capaz?';
        subtitle.textContent = `Responde con tus valores reales · ${votesCount}/${expectedVotes} listos`;
      }

      const qCard = document.createElement('div');
      qCard.className = 'story-preview-card';
      const qP = document.createElement('p');
      qP.className = 'story-preview-full';
      qP.textContent = room.currentPremise?.text || '';
      qCard.appendChild(qP);
      mpVoteNodes.push(qCard);

      [
        { value: 'yes', label: 'Sí, lo haría', hint: '+1 punto (más asqueroso)' },
        { value: 'no', label: 'No, ni loco', hint: '0 puntos' }
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          myVote === opt.value
            ? 'vote-candidate-btn selected'
            : 'vote-candidate-btn';
        btn.disabled = Boolean(myVote);

        const strong = document.createElement('strong');
        strong.textContent = opt.label;
        const hint = document.createElement('span');
        hint.className = 'form-label';
        hint.textContent = opt.hint;
        btn.append(strong, hint);

        if (myVote === opt.value) {
          const stamp = document.createElement('span');
          stamp.className = 'vote-stamp-badge vote-stamp';
          stamp.textContent = 'VOTO REGISTRADO';
          btn.appendChild(stamp);
        }

        btn.addEventListener('click', async () => {
          try {
            AudioFX.playVote();
            dom.actionPanel.classList.remove('modal-voted-flash');
            void dom.actionPanel.offsetWidth;
            dom.actionPanel.classList.add('modal-voted-flash');
            await GameEngine.castVote(room.roomId, opt.value);
          } catch (err) {
            AudioFX.playError();
            showToast(err.message, 'error');
          }
        });
        grid.appendChild(btn);
      });

      mpVoteNodes.push(grid);
      dom.actionPanel.replaceChildren(...mpVoteNodes);
      return;
    }

    if (isCompleteVote) {
      const closerUid = room.storyOrder?.[2];
      const closerName = room.players?.[closerUid]?.name || 'el cierre';
      if (!myVote) {
        title.textContent = '¿La historia valió la pena?';
        subtitle.textContent = `${votesCount}/${expectedVotes} votos listos · Si gana el Sí, +1 para ${closerName}.`;
      }

      const storyCard = document.createElement('div');
      storyCard.className = 'story-preview-card';
      const p1 = (room.answers?.[room.storyOrder?.[0]] || '...').trimEnd().replace(/,+$/, '');
      const p2 = (room.answers?.[room.storyOrder?.[1]] || '...').trim();
      const p3 = (room.answers?.[room.storyOrder?.[2]] || '...').trim();
      const fullStory = `${p1}, ${p2} ${p3}`;
      const storyP = document.createElement('p');
      storyP.className = 'story-preview-full';
      storyP.textContent = fullStory;
      storyCard.appendChild(storyP);
      mpVoteNodes.push(storyCard);

      [
        { value: 'yes', label: 'Sí, estuvo buena', hint: `+1 punto para ${closerName}` },
        { value: 'no', label: 'No, estuvo mala', hint: 'Nadie suma punto' }
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          myVote === opt.value
            ? 'vote-candidate-btn selected'
            : 'vote-candidate-btn';
        btn.disabled = Boolean(myVote);

        const strong = document.createElement('strong');
        strong.textContent = opt.label;
        const hint = document.createElement('span');
        hint.className = 'form-label';
        hint.textContent = opt.hint;
        btn.append(strong, hint);

        if (myVote === opt.value) {
          const stamp = document.createElement('span');
          stamp.className = 'vote-stamp-badge vote-stamp';
          stamp.textContent = 'VOTO REGISTRADO';
          btn.appendChild(stamp);
        }

        btn.addEventListener('click', async () => {
          try {
            AudioFX.playVote();
            dom.actionPanel.classList.remove('modal-voted-flash');
            void dom.actionPanel.offsetWidth;
            dom.actionPanel.classList.add('modal-voted-flash');
            await GameEngine.castVote(room.roomId, opt.value);
          } catch (err) {
            AudioFX.playError();
            showToast(err.message, 'error');
          }
        });
        grid.appendChild(btn);
      });

      mpVoteNodes.push(grid);
      dom.actionPanel.replaceChildren(...mpVoteNodes);
      return;
    }

    if (isWriteVote && !myVote) {
      title.textContent = '¿Cuál fue la mejor respuesta?';
      subtitle.textContent = `${votesCount}/${expectedVotes} votos listos · Respuestas anónimas`;
    } else if (isBombVote && !myVote) {
      title.textContent = '¿Quién dio el peor desenlace?';
      subtitle.textContent = `${votesCount}/${expectedVotes} votos listos · Respuestas anónimas`;
    } else if (isShipVote && !myVote) {
      title.textContent = '¿A quién tiras del barco?';
      subtitle.textContent = `${votesCount}/${expectedVotes} votos listos · ${room.currentPremise?.text || ''}`;
    }

    const baseCandidates = isSpectator
      ? room.playerOrder || []
      : (room.playerOrder || []).filter((uid) => uid !== myUid);

    const candidates =
      isWriteVote || isBombVote
        ? [...baseCandidates].sort((a, b) => {
            const ha = `${room.round}_${myUid}_${a}`;
            const hb = `${room.round}_${myUid}_${b}`;
            return ha.localeCompare(hb);
          })
        : baseCandidates;

    candidates.forEach((targetUid) => {
      const targetPlayer = room.players[targetUid];
      const role = targetPlayer?.roleId ? CHARACTERS[targetPlayer.roleId] : null;
      const stance = targetPlayer?.stanceId ? DEBATE_ROLES[targetPlayer.stanceId] : null;
      const sRole = targetPlayer?.storyRole ? STORY_ROLES[targetPlayer.storyRole] : null;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        myVote === targetUid
          ? 'vote-candidate-btn selected'
          : 'vote-candidate-btn';
      btn.disabled = Boolean(myVote);

      if (isWriteVote || isBombVote) {
        const quoteEl = document.createElement('strong');
        quoteEl.className = 'write-answer-quote';
        quoteEl.textContent = `"${room.answers?.[targetUid] || '(Sin respuesta)'}"`;
        const hintEl = document.createElement('span');
        hintEl.className = 'form-label';
        hintEl.textContent = isBombVote ? 'Desenlace anónimo' : 'Respuesta anónima';
        btn.append(quoteEl, hintEl);
      } else {
        const nameEl = document.createElement('strong');
        nameEl.textContent = targetPlayer?.name || 'Jugador';

        const roleEl = document.createElement('span');
        roleEl.className = 'form-label';
        roleEl.textContent = isShipVote
          ? targetPlayer?.shipSecret || ''
          : isCompleteVote
            ? `${sRole?.label || ''} · "${room.answers?.[targetUid] || '...'}"`
            : role
              ? stance
                ? `${role.title} · ${stance.label}`
                : role.title
              : '';

        btn.append(nameEl, roleEl);
      }

      if (myVote === targetUid) {
        const stamp = document.createElement('span');
        stamp.className = 'vote-stamp-badge vote-stamp';
        stamp.textContent = 'VOTO REGISTRADO';
        btn.appendChild(stamp);
      }

      btn.addEventListener('click', async () => {
        try {
          AudioFX.playVote();
          dom.actionPanel.classList.remove('modal-voted-flash');
          void dom.actionPanel.offsetWidth;
          dom.actionPanel.classList.add('modal-voted-flash');
          await GameEngine.castVote(room.roomId, targetUid);
        } catch (err) {
          AudioFX.playError();
          showToast(err.message, 'error');
        }
      });

      grid.appendChild(btn);
    });

    mpVoteNodes.push(grid);
    dom.actionPanel.replaceChildren(...mpVoteNodes);
    return;
  }

  // Fase verdict: muestra quién se quedó el punto y solo los pts totales (sin votos ni quién votó por quién)
  const winnerUid = room.lastRoundWinner;
  const winner = winnerUid ? room.players[winnerUid] : null;
  const sacrificedUid = room.lastRoundSacrificed;
  const sacrificed = sacrificedUid ? room.players[sacrificedUid] : null;
  const yesUids = room.lastRoundYesUids || [];
  const isCompleteVerdict = room.gameMode === 'complete';
  const isShipVerdict = room.gameMode === 'ship';
  const isDignityVerdict = room.gameMode === 'dignity';

  const title = document.createElement('h3');
  title.id = 'modal-action-title';
  title.className = 'modal-title';
  title.textContent = isCompleteVerdict
    ? winner
      ? `¡Historia aprobada! ${winner.name} suma +1`
      : 'Historia rechazada · Nadie suma punto'
    : isShipVerdict
      ? sacrificed
        ? `${sacrificed.name} fue tirado del barco`
        : 'Empate: nadie fue tirado del barco'
      : isDignityVerdict
        ? yesUids.length > 0
          ? `${yesUids.map((u) => room.players?.[u]?.name || '').join(', ')} dijo SÍ (+1)`
          : 'Nadie se atrevió a decir Sí'
        : winner
          ? `${winner.name} se queda el punto (+1)`
          : 'Empate: nadie se queda el punto';

  const list = document.createElement('div');
  list.className = 'verdict-votes-list';

  const sortedPlayers = (room.playerOrder || [])
    .map((uid) => room.players[uid])
    .filter(Boolean)
    .sort((a, b) => (b.score || 0) - (a.score || 0));

  sortedPlayers.forEach((p, idx) => {
    const row = document.createElement('div');
    row.className = 'verdict-vote-row vote-reveal-item';
    row.style.animationDelay = `${idx * 0.2}s`;

    const left = document.createElement('span');
    left.textContent = isShipVerdict
      ? sacrificedUid
        ? p.uid === sacrificedUid
          ? `${p.name} · Expulsado`
          : `${p.name} · Sobrevive (+1)`
        : p.name
      : isDignityVerdict
        ? yesUids.includes(p.uid)
          ? `${p.name} · Dijo SÍ (+1)`
          : `${p.name} · Dijo NO`
        : p.uid === winnerUid
          ? `${p.name} · +1 punto`
          : p.name;

    const right = document.createElement('strong');
    right.textContent = `${p.score || 0} pts`;

    row.append(left, right);
    list.appendChild(row);
  });

  const nodes = [title, list];

  if (isHost) {
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary btn-full';
    nextBtn.textContent = 'Siguiente Tarjeta';
    nextBtn.addEventListener('click', async () => {
      AudioFX.playClick();
      nextBtn.disabled = true;
      try {
        if (room.isLocal) {
          LocalEngine.startRound();
        } else {
          await GameEngine.startRound(room.roomId);
        }
      } catch (err) {
        AudioFX.playError();
        showToast(err.message, 'error');
        nextBtn.disabled = false;
      }
    });
    nodes.push(nextBtn);
  } else {
    const waitNote = document.createElement('p');
    waitNote.className = 'hero-subtitle';
    waitNote.textContent = 'Esperando a que el anfitrión pase a la siguiente tarjeta...';
    nodes.push(waitNote);
  }

  dom.actionPanel.replaceChildren(...nodes);
}

function renderModeIntroOverlay(room) {
  if (room.phase !== 'intro') {
    hideModal(dom.modalModeIntro);
    return;
  }

  const modeInfo = {
    classic: {
      title: 'Modo Clásico',
      desc: 'Cada ronda recibes un personaje, una clasificación y una postura (A FAVOR, EN CONTRA o IMPARCIAL). Lee tu contexto y debate atacando la hipocresía de los demás.'
    },
    quick: {
      title: 'Escribe tus respuestas',
      desc: 'Sin personajes ni roles: tienen 10 segundos para leer la pregunta y 20 segundos para escribir lo que se les ocurra. Al final votan de forma anónima por la mejor respuesta.'
    },
    complete: {
      title: 'Modo Completar',
      desc: 'Sin personajes: cada ronda arman una mini-historia en orden (Inicio → Positivo → Desenlace Malo) con 20s por turno. Al final votan Sí o No si la historia estuvo buena; si gana el Sí, el punto es para el del Desenlace Malo.'
    },
    ship: {
      title: '¿A quién tiras del barco?',
      desc: 'Cada uno lee su secreto funable en privado. Cuando todos lo saltan, se revelan los 3 secretos y tienen 30 segundos de caos para pelear, acusar y hacer alianzas antes de votar a quién sacrificar.'
    },
    dignity: {
      title: 'Subasta de Dignidad',
      desc: 'Responde con tus valores reales si serías capaz o no de hacer cosas humillantes (solo Sí o No). Quien acumule más "Sí" al final gana por ser la persona más asquerosa.'
    },
    bomb: {
      title: 'El peor desenlace',
      desc: 'Frente a una situación cotidiana, inventa un giro en 20s y vota de forma anónima quién dio el peor desenlace.'
    }
  };

  const info = modeInfo[room.gameMode || 'classic'] || modeInfo.classic;
  if (dom.modeIntroTitle) dom.modeIntroTitle.textContent = info.title;
  if (dom.modeIntroDesc) dom.modeIntroDesc.textContent = info.desc;

  if (room.isLocal) {
    if (dom.modeIntroStatus) {
      dom.modeIntroStatus.textContent = 'Toca la X arriba para empezar la partida';
    }
    if (dom.btnCloseModeIntro) dom.btnCloseModeIntro.disabled = false;
  } else {
    const myUid = GameEngine.getCurrentUid();
    const dismissed = room.introDismissed || {};
    const count = Object.keys(dismissed).length;
    const total = (room.playerOrder || []).length;
    const iDismissed = Boolean(dismissed[myUid]);
    const isPlayer = Boolean(room.players?.[myUid]);

    if (dom.btnCloseModeIntro) {
      dom.btnCloseModeIntro.disabled = !isPlayer || iDismissed;
    }
    if (dom.modeIntroStatus) {
      dom.modeIntroStatus.textContent = !isPlayer
        ? `Esperando a que los 3 jugadores cierren el aviso (${count}/${total})...`
        : iDismissed
          ? `¡Listo! Esperando a los demás (${count}/${total})...`
          : `Toca la X arriba para empezar (${count}/${total} listos)`;
    }
  }

  showModal(dom.modalModeIntro);
}

function renderAccusationOverlay(room) {
  const acc = room.accusation;
  const myUid = GameEngine.getCurrentUid();

  // Notificar resultado cuando termina una acusación
  const res = room.lastAccusationResult;
  if (res?.id && res.id !== state.lastAccusationResultId) {
    state.lastAccusationResultId = res.id;
    const penalizedName = room.players?.[res.penalizedUid]?.name || 'Jugador';
    if (res.approved) {
      AudioFX.playError();
      showToast(`¡Acusación aprobada! ${penalizedName} pierde 1 punto.`, 'error');
    } else {
      AudioFX.playError();
      showToast(`¡Acusación sin respaldo! ${penalizedName} pierde 1 punto.`, 'error');
    }
  }

  if (!acc?.active) {
    hideModal(dom.modalAccusation);
    state.lastAccusationId = null;
    return;
  }

  // Alarma al abrirse por primera vez
  if (state.lastAccusationId !== acc.id) {
    state.lastAccusationId = acc.id;
    hideModal(dom.modalAccusePick);
    AudioFX.playError();
    if (navigator.vibrate) navigator.vibrate([80, 60, 120]);
  }

  showModal(dom.modalAccusation);

  const accuserName = room.players?.[acc.accuserUid]?.name || 'Jugador';
  const targetName = room.players?.[acc.targetUid]?.name || 'Jugador';
  dom.accusationSummary.textContent = `${accuserName} acusa a ${targetName} de romper una regla. Votan los otros 2 jugadores:`;

  const eligibleVoters =
    acc.eligibleVoters ||
    (room.playerOrder || []).filter((uid) => uid !== acc.targetUid);
  const votes = acc.votes || {};
  const votesCount = Object.keys(votes).length;
  const expected = eligibleVoters.length;
  dom.accusationProgress.textContent = `${votesCount}/${expected} votos listos...`;

  if (room.isLocal) {
    const voterIdx = acc.localVoterIdx ?? 0;
    const voterUid = eligibleVoters[voterIdx];
    const voter = room.players?.[voterUid];

    if (!acc.localReady) {
      const info = document.createElement('p');
      info.className = 'hero-subtitle';
      info.textContent = `Turno de ${voter?.name || 'Jugador'} · ¿Listo para votar la acusación? (${targetName} no vota)`;

      const readyBtn = document.createElement('button');
      readyBtn.type = 'button';
      readyBtn.className = 'btn btn-primary btn-full';
      readyBtn.textContent = 'Continuar';
      readyBtn.addEventListener('click', () => {
        AudioFX.playClick();
        LocalEngine.setLocalAccusationReady();
      });
      dom.accusationOptions.replaceChildren(info, readyBtn);
      return;
    }

    const order = acc.candidateOrder?.length ? acc.candidateOrder : (room.playerOrder || []);
    const buttons = order.map((uid) => {
      const p = room.players[uid];
      const role = p?.roleId ? CHARACTERS[p.roleId] : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vote-candidate-btn';

      const nameEl = document.createElement('strong');
      nameEl.textContent = uid === acc.targetUid ? `${p.name} · Acusado` : p.name;

      const roleEl = document.createElement('span');
      roleEl.className = 'form-label';
      roleEl.textContent = role ? role.title : '';

      btn.append(nameEl, roleEl);
      btn.addEventListener('click', () => {
        try {
          AudioFX.playVote();
          LocalEngine.castAccusationVote(uid);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
      return btn;
    });
    dom.accusationOptions.replaceChildren(...buttons);
    return;
  }

  const isPlayer = Boolean(room.players?.[myUid]);
  const isAccused = myUid === acc.targetUid;
  const myVote = votes[myUid];

  if (!isPlayer || isAccused) {
    const info = document.createElement('p');
    info.className = 'hero-subtitle';
    info.textContent = isAccused
      ? 'Has sido acusado. Esperando el voto de los otros 2 jugadores...'
      : 'Los otros 2 jugadores están votando la penalización...';
    dom.accusationOptions.replaceChildren(info);
    return;
  }

  const buttons = (room.playerOrder || []).map((uid) => {
    const p = room.players[uid];
    const role = p?.roleId ? CHARACTERS[p.roleId] : null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      myVote === uid ? 'vote-candidate-btn selected' : 'vote-candidate-btn';
    btn.disabled = Boolean(myVote);

    const nameEl = document.createElement('strong');
    nameEl.textContent =
      uid === acc.targetUid ? `${p.name} · Acusado` : p.name;

    const roleEl = document.createElement('span');
    roleEl.className = 'form-label';
    roleEl.textContent = role ? role.title : '';

    btn.append(nameEl, roleEl);

    if (myVote === uid) {
      const stamp = document.createElement('span');
      stamp.className = 'vote-stamp-badge vote-stamp';
      stamp.textContent = 'MARCADO';
      btn.appendChild(stamp);
    }

    btn.addEventListener('click', async () => {
      try {
        AudioFX.playVote();
        await GameEngine.castAccusationVote(state.roomId, uid);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    return btn;
  });

  dom.accusationOptions.replaceChildren(...buttons);
}

function renderGameOverView(room) {
  clearTimers();
  AudioFX.playVictoryFanfare();
  celebrateBurst(75);
  setTimeout(() => celebrateBurst(50), 450);

  const myUid = GameEngine.getCurrentUid();
  const isHost = room.isLocal ? true : room.hostUid === myUid;

  const sortedPlayers = (room.playerOrder || [])
    .map((uid) => room.players[uid])
    .filter(Boolean)
    .sort((a, b) => (b.score || 0) - (a.score || 0));

  const topScore = sortedPlayers[0]?.score || 0;
  const topWinners = sortedPlayers.filter((p) => (p.score || 0) === topScore);
  dom.gameoverHeading.textContent =
    topWinners.length > 1
      ? `Empate · ${topWinners.map((p) => p.name).join(' y ')}`
      : room.gameMode === 'dignity'
        ? `${sortedPlayers[0]?.name || 'Ganador'} · ¡La persona más asquerosa!`
        : room.gameMode === 'ship'
          ? `${sortedPlayers[0]?.name || 'Ganador'} · ¡Sobreviviente del barco!`
          : sortedPlayers[0]?.name || 'Ganador';

  const rows = sortedPlayers.map((p, idx) => {
    const row = document.createElement('div');
    row.className = idx === 0 ? 'standing-row first' : 'standing-row';

    const left = document.createElement('span');
    left.textContent = `${idx + 1}. ${p.name}`;

    const right = document.createElement('strong');
    right.className = 'score-chip-pts';
    right.textContent = `${p.score || 0} pts`;

    row.append(left, right);
    return row;
  });

  dom.podiumStandings.replaceChildren(...rows);
  dom.btnPlayAgain.classList.toggle('hidden', !isHost);
}

function renderDeckModalList() {
  const deck = state.roomData
    ? state.roomData.deck || []
    : LocalEngine.getActiveDeck();
  if (dom.localDeckCount) {
    dom.localDeckCount.textContent = String(deck.length);
  }
  const items = deck.map((card) => {
    const row = document.createElement('div');
    row.className = card.used ? 'deck-item used' : 'deck-item';

    const text = document.createElement('p');
    text.className = 'deck-item-text';
    text.textContent = card.text;

    const actions = document.createElement('div');
    actions.className = 'deck-item-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = 'Editar';
    editBtn.addEventListener('click', () => {
      state.editingCardId = card.id;
      dom.inputEditCardText.value = card.text;
      showModal(dom.modalEditCard);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = 'Borrar';
    delBtn.addEventListener('click', async () => {
      try {
        if (!state.roomData || state.roomData.isLocal) {
          LocalEngine.deleteCard(card.id);
          renderDeckModalList();
        } else {
          await DeckManager.deleteCard(state.roomId, card.id);
        }
        showToast('Carta eliminada', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    actions.append(editBtn, delBtn);
    row.append(text, actions);
    return row;
  });

  dom.deckCardsList.replaceChildren(...items);
}

/* ==========================================================================
   SUSCRIPCIÓN A SALA Y EVENTOS
   ========================================================================== */

function syncTopbarRoomState() {
  const inRoom = Boolean(state.roomId);
  dom.btnClearCache?.classList.toggle('hidden', inRoom);
  dom.btnTopbarBack?.classList.toggle('hidden', !inRoom);

  const isPlaying = state.roomData?.status === 'playing';
  if (dom.brandTitle) {
    dom.brandTitle.textContent = isPlaying
      ? MODE_DISPLAY_NAMES[state.roomData?.gameMode || 'classic'] || 'QTLR'
      : 'QTLR';
  }
}

function enterRoom(roomId) {
  state.roomId = roomId;
  state.lastPhaseKey = null;
  state.lastPlayerCount = 0;
  syncTopbarRoomState();

  dom.topbarRoomCode.textContent = roomId;
  dom.btnRoomPill.classList.add('hidden');

  GameEngine.subscribeToRoom(
    roomId,
    (roomData) => {
      const myUid = GameEngine.getCurrentUid();
      const stillInRoom =
        Boolean(roomData.players?.[myUid]) || Boolean(roomData.spectators?.[myUid]);
      if (!stillInRoom) {
        AudioFX.playError();
        exitToLobby('Fuiste retirado de la sala por el anfitrión.');
        return;
      }

      state.roomData = roomData;
      syncTopbarRoomState();
      AudioFX.setMusicMode(roomData.status === 'playing' ? 'game' : 'menu');

      const showPillInGame =
        roomData.status === 'playing' && Boolean(roomData.allowSpectators);
      dom.btnRoomPill.classList.toggle('hidden', !showPillInGame);

      if (roomData.status === 'waiting') {
        switchView('waiting');
        renderWaitingView(roomData);
      } else if (roomData.status === 'gameover') {
        dom.modalAction.classList.add('hidden');
        switchView('gameover');
        renderGameOverView(roomData);
      } else {
        switchView('game');
        renderGameView(roomData);
      }

      if (!dom.modalDeck.classList.contains('hidden')) {
        renderDeckModalList();
      }
    },
    () => {
      exitToLobby('La sala fue cerrada por el anfitrión.');
    },
    (err) => {
      showToast(`Error de sincronización: ${err.message}`, 'error');
    }
  );
}

function exitToLobby(notice = null) {
  clearTimers();
  GameEngine.stopListening();
  LocalEngine.stop();
  AudioFX.setMusicMode('menu');
  state.roomId = null;
  state.roomData = null;
  state.lastPhaseKey = null;
  state.lastScores = {};
  state.localActivePlayerUid = 'local_p1';
  dom.btnRoomPill.classList.add('hidden');
  hideModal(dom.modalAction);
  hideModal(dom.modalDeck);
  hideModal(dom.modalEditCard);
  hideModal(dom.modalAccusation);
  hideModal(dom.modalAccusePick);
  hideModal(dom.modalConfirm);
  hideModal(dom.modalModeIntro);
  syncTopbarRoomState();
  switchView('lobby');
  if (notice) showToast(notice, 'info');
}

function setupTiltEffect() {
  const card = dom.myRoleCard3d;
  card.addEventListener('mousemove', (e) => {
    if (!card.classList.contains('is-flipped')) return;
    const rect = card.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    card.style.transform = `rotateY(180deg) rotateX(${(-y * 8).toFixed(2)}deg) rotateZ(${(x * 3).toFixed(2)}deg)`;
  });
  card.addEventListener('mouseleave', () => {
    if (card.classList.contains('is-flipped')) {
      card.style.transform = '';
    }
  });
}

function bindEvents() {
  updateAudioUI();

  // Intentar iniciar música apenas abre el juego y garantizar arranque al primer gesto o en Continuar
  AudioFX.unlockAndStartMusic();
  const unlockAudio = () => {
    AudioFX.unlockAndStartMusic();
    document.removeEventListener('pointerdown', unlockAudio);
    document.removeEventListener('keydown', unlockAudio);
  };
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('keydown', unlockAudio, { passive: true });

  dom.btnSplashContinue?.addEventListener('click', () => {
    AudioFX.unlockAndStartMusic();
    AudioFX.playClick();
    if (!dom.splashScreen) return;
    dom.splashScreen.classList.add('is-leaving');
    setTimeout(() => {
      dom.splashScreen.classList.add('hidden');
      dom.splashScreen.classList.remove('is-leaving');
    }, 280);
  });

  const handleToggleMute = () => {
    const muted = AudioFX.toggleMute();
    updateAudioUI();
    if (!muted) AudioFX.playClick();
  };
  dom.btnMute.addEventListener('click', handleToggleMute);
  dom.btnMobileMute?.addEventListener('click', handleToggleMute);

  dom.sliderMasterVolume.addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    AudioFX.setMasterVolume(pct / 100);
    updateAudioUI();
  });

  dom.sliderSfxVolume.addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    AudioFX.setSfxVolume(pct / 100);
    updateAudioUI();
  });

  dom.sliderMusicVolume.addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    AudioFX.setMusicVolume(pct / 100);
    updateAudioUI();
  });

  dom.btnAudioMixer.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.audioMixerPopover.classList.toggle('hidden');
  });

  // Modal de confirmación personalizado (reemplaza el diálogo nativo del navegador)
  let confirmAction = null;
  const closeConfirmModal = () => {
    confirmAction = null;
    hideModal(dom.modalConfirm);
  };
  const openConfirmModal = ({ title, message, confirmText = 'Confirmar', onConfirm }) => {
    if (dom.confirmTitle) dom.confirmTitle.textContent = title;
    if (dom.confirmMessage) dom.confirmMessage.textContent = message;
    if (dom.btnConfirmOk) dom.btnConfirmOk.textContent = confirmText;
    confirmAction = onConfirm;
    showModal(dom.modalConfirm);
  };

  dom.btnCloseConfirm?.addEventListener('click', () => {
    AudioFX.playClick();
    closeConfirmModal();
  });
  dom.btnConfirmCancel?.addEventListener('click', () => {
    AudioFX.playClick();
    closeConfirmModal();
  });
  dom.modalConfirm?.addEventListener('click', (e) => {
    if (e.target === dom.modalConfirm) closeConfirmModal();
  });
  dom.btnConfirmOk?.addEventListener('click', async () => {
    AudioFX.playClick();
    const fn = confirmAction;
    closeConfirmModal();
    if (fn) await fn();
  });

  // Menú hamburguesa en móvil (al abrirse, se desvanece el mute rápido y aparece el completo dentro)
  const setMobileMenuOpen = (open) => {
    dom.topbarMenu?.classList.toggle('menu-open', open);
    dom.btnMobileMute?.classList.toggle('is-faded', open);
    dom.iconMenuOpen?.classList.toggle('hidden', open);
    dom.iconMenuClose?.classList.toggle('hidden', !open);
    dom.btnMobileMenu?.setAttribute('aria-expanded', String(open));
  };

  dom.btnMobileMenu?.addEventListener('click', (e) => {
    e.stopPropagation();
    AudioFX.playClick();
    const isOpen = dom.topbarMenu?.classList.contains('menu-open');
    setMobileMenuOpen(!isOpen);
  });

  dom.topbarMenu?.querySelector('.topbar-menu-buttons')?.addEventListener('click', () => {
    setMobileMenuOpen(false);
  });

  const performCacheReload = async () => {
    if (dom.btnClearCache) dom.btnClearCache.disabled = true;
    showToast('Limpiando caché y actualizando...', 'info');
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      await Promise.all([
        fetch('./index.html', { cache: 'reload' }),
        fetch('./css/main.css', { cache: 'reload' }),
        fetch('./css/animations.css', { cache: 'reload' }),
        fetch('./js/ui-controller.js', { cache: 'reload' }),
        fetch('./js/game-engine.js', { cache: 'reload' }),
        fetch('./js/local-engine.js', { cache: 'reload' }),
        fetch('./js/audio-fx.js', { cache: 'reload' })
      ]).catch(() => {});
    } catch {
      // Continuar con recarga aunque falle algún permiso de caché
    }
    const cleanUrl = `${window.location.origin}${window.location.pathname}?v=${Date.now()}`;
    window.location.replace(cleanUrl);
  };

  dom.btnClearCache.addEventListener('click', () => {
    AudioFX.playClick();
    openConfirmModal({
      title: '¿Recargar la página?',
      message: 'Se limpiará la caché local y se cargará la versión más reciente del juego.',
      confirmText: 'Recargar',
      onConfirm: performCacheReload
    });
  });

  // Botón de volver (flecha) cuando está dentro de una sala o partida
  const requestLeaveRoom = () => {
    if (!state.roomId) return;
    AudioFX.playClick();
    const isLocal = Boolean(state.roomData?.isLocal);
    const isHost = !isLocal && state.roomData?.hostUid === GameEngine.getCurrentUid();
    openConfirmModal({
      title: isLocal ? '¿Salir de la partida local?' : '¿Abandonar la sala?',
      message: isLocal
        ? 'Se perderá el progreso de la partida actual.'
        : isHost
          ? 'Eres el anfitrión: si sales, la sala se cerrará para todos los jugadores.'
          : 'Saldrás de la mesa actual y volverás al inicio.',
      confirmText: 'Salir',
      onConfirm: async () => {
        const id = state.roomId;
        exitToLobby();
        if (!isLocal && id) {
          await GameEngine.leaveRoom(id);
        }
      }
    });
  };

  dom.btnTopbarBack?.addEventListener('click', requestLeaveRoom);

  document.addEventListener('click', (e) => {
    if (
      !dom.audioMixerPopover.classList.contains('hidden') &&
      !dom.audioMixerPopover.contains(e.target) &&
      e.target !== dom.btnAudioMixer
    ) {
      dom.audioMixerPopover.classList.add('hidden');
    }
    if (
      dom.topbarMenu?.classList.contains('menu-open') &&
      !dom.topbarMenu.contains(e.target) &&
      !dom.btnMobileMenu?.contains(e.target)
    ) {
      setMobileMenuOpen(false);
    }
  });

  dom.btnRoomPill.addEventListener('click', copyRoomCode);
  dom.btnCopyCode.addEventListener('click', copyRoomCode);

  dom.btnCreateRoom.addEventListener('click', async () => {
    AudioFX.playClick();
    dom.btnCreateRoom.disabled = true;
    try {
      const roomId = await GameEngine.createRoom(dom.inputName.value);
      enterRoom(roomId);
      showToast(`Sala ${roomId} creada`, 'success');
    } catch (err) {
      AudioFX.playError();
      showToast(err.message, 'error');
    } finally {
      dom.btnCreateRoom.disabled = false;
    }
  });

  dom.btnJoinRoom.addEventListener('click', async () => {
    AudioFX.playClick();
    dom.btnJoinRoom.disabled = true;
    try {
      const { roomId, asVoter } = await GameEngine.joinRoom(
        dom.inputCode.value,
        dom.inputName.value
      );
      enterRoom(roomId);
      showToast(
        asVoter ? `Conectado como votante a ${roomId}` : `Conectado a la sala ${roomId}`,
        'success'
      );
    } catch (err) {
      AudioFX.playError();
      showToast(err.message, 'error');
    } finally {
      dom.btnJoinRoom.disabled = false;
    }
  });

  const syncSettings = () => {
    if (!state.roomId) return;
    const deckLen = Math.max(1, (state.roomData?.deck || []).length);
    const mode = dom.selectGameMode?.value || 'classic';
    syncRoundOptionsForMode(dom.selectTotalRounds, dom.inputCustomRounds, mode);
    let rounds = mode === 'complete' ? 3 : 10;
    if (dom.selectTotalRounds.value === 'custom') {
      dom.inputCustomRounds.classList.remove('hidden');
      const raw = Math.floor(Number(dom.inputCustomRounds.value) || (mode === 'complete' ? 3 : 1));
      rounds =
        mode === 'complete'
          ? normalizeCompleteRounds(raw, deckLen)
          : Math.max(1, Math.min(deckLen, raw));
      dom.inputCustomRounds.value = String(rounds);
    } else {
      dom.inputCustomRounds.classList.add('hidden');
      const selected = Number(dom.selectTotalRounds.value) || (mode === 'complete' ? 3 : 10);
      rounds =
        mode === 'complete'
          ? normalizeCompleteRounds(selected, deckLen)
          : Math.min(deckLen, selected);
    }
    GameEngine.updateSettings(
      state.roomId,
      rounds,
      60,
      dom.chkAllowSpectators.checked,
      mode
    );
  };

  dom.selectTotalRounds.addEventListener('change', () => {
    const mode = dom.selectGameMode?.value || 'classic';
    if (dom.selectTotalRounds.value === 'custom' && !dom.inputCustomRounds.value) {
      dom.inputCustomRounds.value = String(
        mode === 'complete' ? 3 : Math.min(10, (state.roomData?.deck || []).length || 10)
      );
    }
    syncSettings();
  });
  dom.inputCustomRounds.addEventListener('change', syncSettings);
  dom.selectDebateDuration?.addEventListener('change', syncSettings);
  dom.chkAllowSpectators.addEventListener('change', syncSettings);
  dom.selectGameMode?.addEventListener('change', syncSettings);

  dom.btnStartGame.addEventListener('click', async () => {
    AudioFX.playMatchStart();
    try {
      await GameEngine.startRound(state.roomId);
    } catch (err) {
      AudioFX.playError();
      showToast(err.message, 'error');
    }
  });

  dom.btnLeaveWaiting.addEventListener('click', async () => {
    AudioFX.playClick();
    const id = state.roomId;
    exitToLobby();
    await GameEngine.leaveRoom(id);
  });

  dom.btnGoVoting.addEventListener('click', () => {
    AudioFX.playClick();
    if (state.roomData?.isLocal) {
      LocalEngine.advancePhase('debate', 'voting', null);
    } else {
      GameEngine.advancePhase(state.roomId, 'debate', 'voting', null);
    }
  });

  dom.btnPlayAgain.addEventListener('click', async () => {
    AudioFX.playClick();
    try {
      if (state.roomData?.isLocal) {
        LocalEngine.resetForRematch();
      } else {
        await GameEngine.resetForRematch(state.roomId);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  dom.btnBackLobby.addEventListener('click', async () => {
    AudioFX.playClick();
    const isLocal = Boolean(state.roomData?.isLocal);
    const id = state.roomId;
    exitToLobby();
    if (!isLocal && id) {
      await GameEngine.leaveRoom(id);
    }
  });

  // Pestañas Multijugador / Local en el Lobby con animación WAAPI garantizada
  let activeTabAnim = null;
  const switchLobbyTab = (mode) => {
    if (state.lobbyMode === mode) return;
    AudioFX.playClick();
    state.lobbyMode = mode;
    const isLocal = mode === 'local';

    const card = dom.lobbyTabbedCard;
    const outgoingPanel = isLocal ? dom.panelMultiplayer : dom.panelLocal;
    const incomingPanel = isLocal ? dom.panelLocal : dom.panelMultiplayer;

    if (activeTabAnim) {
      activeTabAnim.cancel();
      activeTabAnim = null;
    }

    const startHeight = card ? card.getBoundingClientRect().height : 0;

    dom.tabModeMultiplayer?.classList.toggle('active', !isLocal);
    dom.tabModeLocal?.classList.toggle('active', isLocal);
    dom.tabModeMultiplayer?.setAttribute('aria-selected', String(!isLocal));
    dom.tabModeLocal?.setAttribute('aria-selected', String(isLocal));

    if (isLocal && dom.localDeckCount) {
      dom.localDeckCount.textContent = String(LocalEngine.getPendingDeck().length);
    }

    outgoingPanel?.classList.add('hidden');
    incomingPanel?.classList.remove('hidden');

    if (card && card.animate && startHeight > 0) {
      const endHeight = card.getBoundingClientRect().height;
      activeTabAnim = card.animate(
        [{ height: `${startHeight}px` }, { height: `${endHeight}px` }],
        { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
      activeTabAnim.onfinish = () => {
        activeTabAnim = null;
      };
    }

    if (incomingPanel && incomingPanel.animate) {
      incomingPanel.animate(
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ],
        {
          duration: 280,
          delay: 40,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards'
        }
      );
    }
  };
  dom.tabModeMultiplayer?.addEventListener('click', () => switchLobbyTab('multiplayer'));
  dom.tabModeLocal?.addEventListener('click', () => switchLobbyTab('local'));

  dom.selectLocalRounds?.addEventListener('change', () => {
    const isCustom = dom.selectLocalRounds.value === 'custom';
    dom.inputLocalCustomRounds?.classList.toggle('hidden', !isCustom);
    if (isCustom && !dom.inputLocalCustomRounds.value) {
      dom.inputLocalCustomRounds.value = '10';
    }
  });

  dom.selectLocalGameMode?.addEventListener('change', () => {
    const mode = dom.selectLocalGameMode.value;
    LocalEngine.setPendingMode(mode);
    if (dom.localDeckCount) {
      dom.localDeckCount.textContent = String(LocalEngine.getPendingDeck(mode).length);
    }
    syncRoundOptionsForMode(
      dom.selectLocalRounds,
      dom.inputLocalCustomRounds,
      mode
    );
  });

  dom.btnStartLocalGame?.addEventListener('click', () => {
    AudioFX.playMatchStart();
    try {
      const deckLen = LocalEngine.getPendingDeck().length || 86;
      const localMode = dom.selectLocalGameMode?.value || 'classic';
      const rawRounds =
        dom.selectLocalRounds.value === 'custom'
          ? Math.floor(Number(dom.inputLocalCustomRounds.value) || (localMode === 'complete' ? 3 : 10))
          : Number(dom.selectLocalRounds.value) || (localMode === 'complete' ? 3 : 10);
      const rounds =
        localMode === 'complete'
          ? normalizeCompleteRounds(rawRounds, deckLen)
          : Math.max(1, Math.min(deckLen, rawRounds));

      state.roomId = 'LOCAL';
      state.lastPhaseKey = null;
      state.lastScores = {};
      state.localActivePlayerUid = 'local_p1';
      syncTopbarRoomState();

      LocalEngine.subscribe((roomData) => {
        state.roomData = roomData;
        syncTopbarRoomState();
        AudioFX.setMusicMode(roomData.status === 'playing' ? 'game' : 'menu');
        dom.btnRoomPill.classList.add('hidden');

        if (roomData.status === 'gameover') {
          dom.modalAction.classList.add('hidden');
          switchView('gameover');
          renderGameOverView(roomData);
        } else {
          switchView('game');
          renderGameView(roomData);
        }

        if (!dom.modalDeck.classList.contains('hidden')) {
          renderDeckModalList();
        }
      });

      LocalEngine.createLocalMatch(
        [
          dom.inputLocalP1.value,
          dom.inputLocalP2.value,
          dom.inputLocalP3.value
        ],
        rounds,
        60,
        dom.selectLocalGameMode?.value || 'classic'
      );
    } catch (err) {
      AudioFX.playError();
      showToast(err.message, 'error');
    }
  });

  // Gestor de Mazos
  const openDeckModal = () => {
    AudioFX.playClick();
    renderDeckModalList();
    showModal(dom.modalDeck);
  };

  dom.btnOpenDeckWaiting.addEventListener('click', openDeckModal);
  dom.btnOpenDeckGame.addEventListener('click', openDeckModal);
  dom.btnOpenDeckLocal?.addEventListener('click', openDeckModal);
  dom.btnCloseDeckModal.addEventListener('click', () => {
    hideModal(dom.modalDeck);
  });

  dom.btnAddCard.addEventListener('click', async () => {
    try {
      if (!state.roomData || state.roomData.isLocal) {
        LocalEngine.addCard(dom.inputNewCard.value);
        renderDeckModalList();
      } else {
        await DeckManager.addCard(
          state.roomId,
          dom.inputNewCard.value,
          state.roomData?.deck || []
        );
      }
      dom.inputNewCard.value = '';
      showToast('Carta añadida al bar', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  dom.btnExportDeck.addEventListener('click', () => {
    const deck = state.roomData
      ? state.roomData.deck || []
      : LocalEngine.getActiveDeck();
    DeckManager.exportDeckJSON(deck);
    showToast('Mazo exportado correctamente', 'success');
  });

  dom.inputImportDeck.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      let count;
      if (!state.roomData || state.roomData.isLocal) {
        count = await LocalEngine.importDeckJSON(file);
        renderDeckModalList();
      } else {
        count = await DeckManager.importDeckJSON(state.roomId, file);
      }
      showToast(`Mazo importado · ${count} cartas`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  dom.btnCloseEditModal.addEventListener('click', () => {
    hideModal(dom.modalEditCard);
  });

  dom.btnSaveEditCard.addEventListener('click', async () => {
    if (!state.editingCardId) return;
    try {
      if (!state.roomData || state.roomData.isLocal) {
        LocalEngine.editCard(state.editingCardId, dom.inputEditCardText.value);
        renderDeckModalList();
      } else {
        await DeckManager.editCard(
          state.roomId,
          state.editingCardId,
          dom.inputEditCardText.value
        );
      }
      hideModal(dom.modalEditCard);
      showToast('Carta actualizada', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Reglas (icono en barra superior)
  dom.btnOpenRules?.addEventListener('click', () => {
    AudioFX.playClick();
    showModal(dom.modalRules);
  });
  dom.btnCloseRulesModal?.addEventListener('click', () => {
    AudioFX.playClick();
    hideModal(dom.modalRules);
  });

  dom.btnCloseModeIntro?.addEventListener('click', async () => {
    AudioFX.playClick();
    const room = state.roomData;
    if (!room || room.phase !== 'intro') return;
    if (room.isLocal) {
      LocalEngine.dismissModeIntro();
      return;
    }
    try {
      await GameEngine.dismissModeIntro(room.roomId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  dom.modalRules?.addEventListener('click', (e) => {
    if (e.target === dom.modalRules) {
      hideModal(dom.modalRules);
    }
  });

  // Penalización: elegir a quién acusar
  dom.btnOpenPenalty?.addEventListener('click', () => {
    const room = state.roomData;
    if (!room || room.accusation?.active) return;

    AudioFX.playClick();
    if (room.isLocal) {
      const order = room.playerOrder || [];
      let selectedAccuser = state.localActivePlayerUid || order[0];

      const renderLocalAccusePick = () => {
        const accuserRow = document.createElement('div');
        accuserRow.className = 'local-accuser-row';
        order.forEach((uid) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className =
            uid === selectedAccuser ? 'local-switch-btn active' : 'local-switch-btn';
          b.textContent = `Acusa: ${room.players[uid]?.name}`;
          b.addEventListener('click', () => {
            AudioFX.playClick();
            selectedAccuser = uid;
            renderLocalAccusePick();
          });
          accuserRow.appendChild(b);
        });

        const targets = order.filter((uid) => uid !== selectedAccuser);
        const buttons = targets.map((targetUid) => {
          const targetPlayer = room.players?.[targetUid];
          const role = targetPlayer?.roleId ? CHARACTERS[targetPlayer.roleId] : null;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'vote-candidate-btn';

          const nameEl = document.createElement('strong');
          nameEl.textContent = targetPlayer?.name || 'Jugador';
          const roleEl = document.createElement('span');
          roleEl.className = 'form-label';
          roleEl.textContent = role ? role.title : '';

          btn.append(nameEl, roleEl);
          btn.addEventListener('click', () => {
            try {
              AudioFX.playError();
              hideModal(dom.modalAccusePick);
              LocalEngine.startAccusation(selectedAccuser, targetUid);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
          return btn;
        });

        dom.accusePickList.replaceChildren(accuserRow, ...buttons);
      };

      renderLocalAccusePick();
      showModal(dom.modalAccusePick);
      return;
    }

    const myUid = GameEngine.getCurrentUid();
    if (!myUid) return;

    const candidates = (room.playerOrder || []).filter((uid) => uid !== myUid);
    const buttons = candidates.map((targetUid) => {
      const targetPlayer = room.players?.[targetUid];
      const role = targetPlayer?.roleId ? CHARACTERS[targetPlayer.roleId] : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vote-candidate-btn';

      const nameEl = document.createElement('strong');
      nameEl.textContent = targetPlayer?.name || 'Jugador';
      const roleEl = document.createElement('span');
      roleEl.className = 'form-label';
      roleEl.textContent = role ? role.title : '';

      btn.append(nameEl, roleEl);
      btn.addEventListener('click', async () => {
        try {
          AudioFX.playError();
          hideModal(dom.modalAccusePick);
          await GameEngine.startAccusation(state.roomId, targetUid);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
      return btn;
    });

    dom.accusePickList.replaceChildren(...buttons);
    showModal(dom.modalAccusePick);
  });

  dom.btnCloseAccusePick?.addEventListener('click', () => {
    AudioFX.playClick();
    hideModal(dom.modalAccusePick);
  });
  dom.modalAccusePick?.addEventListener('click', (e) => {
    if (e.target === dom.modalAccusePick) {
      hideModal(dom.modalAccusePick);
    }
  });

  // Compartir juego o sala (link + código si está dentro de una sala multijugador)
  dom.btnShare?.addEventListener('click', async () => {
    AudioFX.playClick();
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const inMultiplayerRoom = Boolean(state.roomId && !state.roomData?.isLocal);

    if (inMultiplayerRoom) {
      const roomUrl = `${baseUrl}?room=${encodeURIComponent(state.roomId)}`;
      const copyPayload = `Únete a mi mesa en ¿Quién tiene la razón?\nCódigo: ${state.roomId}\n${roomUrl}`;
      if (navigator.share) {
        try {
          await navigator.share({
            title: '¿Quién tiene la razón?',
            text: `Únete a mi mesa · Código: ${state.roomId}`,
            url: roomUrl
          });
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      navigator.clipboard?.writeText(copyPayload).then(
        () => showToast(`Link y código ${state.roomId} copiados`, 'success'),
        () => showToast('No se pudo copiar al portapapeles', 'error')
      );
      return;
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: '¿Quién tiene la razón?',
          text: '3 personajes entran a un bar, pero una pregunta los juntará y cambiará el rumbo de la noche.',
          url: baseUrl
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    navigator.clipboard?.writeText(baseUrl).then(
      () => showToast('Enlace del juego copiado', 'success'),
      () => showToast('No se pudo copiar al portapapeles', 'error')
    );
  });

  // Pantalla completa (oculto en móvil si ya está instalada como app PWA)
  const isStandalonePwa =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;
  const isMobileDevice =
    window.matchMedia?.('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const rootEl = document.documentElement;
  const canFullscreen = Boolean(
    rootEl.requestFullscreen || rootEl.webkitRequestFullscreen
  );

  if (!canFullscreen || (isMobileDevice && isStandalonePwa)) {
    dom.btnFullscreen?.classList.add('hidden');
  } else {
    const syncFullscreenIcon = () => {
      const isFs = Boolean(
        document.fullscreenElement || document.webkitFullscreenElement
      );
      dom.iconFsEnter?.classList.toggle('hidden', isFs);
      dom.iconFsExit?.classList.toggle('hidden', !isFs);
      if (dom.btnFullscreen) {
        dom.btnFullscreen.title = isFs
          ? 'Salir de pantalla completa'
          : 'Pantalla completa';
        dom.btnFullscreen.setAttribute(
          'aria-label',
          isFs ? 'Salir de pantalla completa' : 'Pantalla completa'
        );
      }
    };

    dom.btnFullscreen?.addEventListener('click', async () => {
      AudioFX.playClick();
      const isFs = Boolean(
        document.fullscreenElement || document.webkitFullscreenElement
      );
      try {
        if (!isFs) {
          if (rootEl.requestFullscreen) {
            await rootEl.requestFullscreen();
          } else if (rootEl.webkitRequestFullscreen) {
            rootEl.webkitRequestFullscreen();
          }
        } else if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } catch {
        showToast('Tu navegador bloqueó la pantalla completa.', 'info');
      }
      syncFullscreenIcon();
    });

    document.addEventListener('fullscreenchange', syncFullscreenIcon);
    document.addEventListener('webkitfullscreenchange', syncFullscreenIcon);
    syncFullscreenIcon();
  }

  // Evitar recarga accidental por deslizamiento (pull-to-refresh) en móvil
  let touchStartY = 0;
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1) return;
      const currentY = e.touches[0].clientY;
      const isPullingDown = currentY > touchStartY;
      const scrollableParent = e.target.closest?.('.modal-body, .deck-list');
      const parentScrolled = scrollableParent && scrollableParent.scrollTop > 0;
      if (window.scrollY <= 0 && isPullingDown && !parentScrolled) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  dom.inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') dom.btnJoinRoom.click();
  });

  dom.inputName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (dom.inputCode.value.trim().length > 0) {
        dom.btnJoinRoom.click();
      } else {
        dom.btnCreateRoom.click();
      }
    }
  });

  dom.inputNewCard.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') dom.btnAddCard.click();
  });

  setupTiltEffect();
}

function normalizeViewportScale() {
  // Medir el tamaño base real del sistema/navegador (estándar = 16px)
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;font-size:medium;line-height:1;';
  probe.textContent = 'M';
  document.body.appendChild(probe);
  const mediumPx = parseFloat(getComputedStyle(probe).fontSize) || 16;
  probe.remove();

  // Compensar si el usuario tiene letra grande o accesibilidad en móvil/navegador
  const fontComp = Math.max(0.55, Math.min(1.1, 16 / mediumPx));

  // Ajustar suavemente si el zoom o la pantalla reducen la altura útil
  const vh = window.visualViewport?.height || window.innerHeight;
  const fitScale = vh < 740 ? Math.max(0.76, vh / 740) : 1;

  // Compensar zoom táctil si existiera
  const vvScale = window.visualViewport?.scale || 1;
  const zoomComp = vvScale > 1.02 ? Math.max(0.65, 1 / vvScale) : 1;

  const finalPx = (16 * fontComp * fitScale * zoomComp).toFixed(2);
  document.documentElement.style.fontSize = `${finalPx}px`;
}

async function autoClearCacheOnOpen() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.register('./sw.js', {
        updateViaCache: 'none'
      });
      reg.update().catch(() => {});
    }
  } catch {
    // Ignorar si el navegador restringe caché/SW en modo privado
  }
}

async function bootstrap() {
  normalizeViewportScale();
  window.addEventListener('resize', normalizeViewportScale, { passive: true });
  window.visualViewport?.addEventListener('resize', normalizeViewportScale, { passive: true });

  autoClearCacheOnOpen();
  initCustomSelects();
  bindEvents();

  const roomParam = new URLSearchParams(window.location.search).get('room');
  if (roomParam && dom.inputCode) {
    const cleanCode = roomParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (cleanCode.length === 6) {
      dom.inputCode.value = cleanCode;
    }
  }
  try {
    await initAuth();
    hideBanner();
  } catch (err) {
    if (err.message === 'FIREBASE_NOT_CONFIGURED') {
      showBanner(
        'Configuración pendiente: agrega tus credenciales de Firebase en js/firebase-config.js para crear o unirte a salas en tiempo real.',
        false
      );
      dom.btnCreateRoom.disabled = true;
      dom.btnJoinRoom.disabled = true;
    } else {
      showBanner(`No se pudo iniciar sesión en Firebase: ${err.message}`, true);
    }
  }
}

bootstrap();
