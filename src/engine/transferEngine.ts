import { AI_REALISM_CONFIG } from '../data/balanceConfig';
import { generatePlayer, getPlayerFullName } from '../data/database';
import { Club, GameState, NewsItem, Player, Position } from '../types/game';
import { RNG, getRNG } from './rng';
import { autoPickLineup, getPositionGroup } from './tactics';
import { postFinance } from './weeklyEngine';

export interface NegotiationState {
  player: Player;
  clubFeeOffer: number; // 0 for free agents
  salaryOffer: number;
  contractYears: number;
  mood: number; // 0..100 (0 = walks away)
  round: number;
  status: 'ACTIVE' | 'ACCEPTED' | 'WALKED_AWAY';
  feedback: string;
}

export function isTransferWindowOpen(state: GameState): 'SOMMER' | 'WINTER' | null {
  if (state.weekIndex <= AI_REALISM_CONFIG.TRANSFER_SUMMER_MAX_WEEK_INDEX) {
    return 'SOMMER';
  }
  const cal = state.calendar[state.weekIndex];
  if (
    cal?.type === 'WINTERPAUSE' ||
    (state.weekIndex >= AI_REALISM_CONFIG.TRANSFER_WINTER_MIN_WEEK_INDEX &&
      state.weekIndex <= AI_REALISM_CONFIG.TRANSFER_WINTER_MAX_WEEK_INDEX)
  ) {
    return 'WINTER';
  }
  return null;
}

function pickNeededPosition(clubPlayers: Player[], rng: RNG): Position {
  const twCount = clubPlayers.filter((p) => getPositionGroup(p.position) === 'TW').length;
  const abwCount = clubPlayers.filter((p) => getPositionGroup(p.position) === 'ABW').length;
  const mfCount = clubPlayers.filter((p) => getPositionGroup(p.position) === 'MF').length;
  const stuCount = clubPlayers.filter((p) => getPositionGroup(p.position) === 'STU').length;

  if (twCount < AI_REALISM_CONFIG.MIN_GOALKEEPERS) return 'TW';
  if (abwCount < AI_REALISM_CONFIG.MIN_DEFENDERS) return rng.pick(['IV', 'IV', 'LV', 'RV'] as Position[]);
  if (mfCount < AI_REALISM_CONFIG.MIN_MIDFIELDERS) return rng.pick(['DM', 'ZM', 'ZM', 'OM', 'LA', 'RA'] as Position[]);
  if (stuCount < AI_REALISM_CONFIG.MIN_FORWARDS) return 'ST';

  return rng.pick(['IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'] as Position[]);
}

export function enforceAiSquadLimits(state: GameState, rng: RNG = getRNG()): GameState {
  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };

  const playersByClub: Record<string, Player[]> = {};
  Object.values(nextPlayers).forEach((p) => {
    if (!p.clubId) return;
    if (!playersByClub[p.clubId]) playersByClub[p.clubId] = [];
    playersByClub[p.clubId].push(p);
  });

  Object.values(nextClubs).forEach((club) => {
    if (club.isAmateur || club.id === state.userClubId) return;
    let squad = [...(playersByClub[club.id] ?? [])];
    let squadChanged = false;
    const targetStr = club.league === 1 ? Math.max(5.5, (club.reputation - 40) / 7) : Math.max(4.5, (club.reputation - 35) / 7);

    // AI Contract renewals & surplus evaluations
    squad.forEach((p) => {
      if (p.contractYears <= 1) {
        const clubAvg = squad.reduce((sum, sp) => sum + sp.strength, 0) / Math.max(1, squad.length);
        if (p.strength >= clubAvg - 1.5 || p.talent >= 3) {
          nextPlayers[p.id] = {
            ...p,
            contractYears: rng.randInt(2, 4),
          };
        } else if (squad.length > 20 && !p.onTransferList) {
          nextPlayers[p.id] = {
            ...p,
            onTransferList: true,
          };
        }
      }
    });

    // AI Youth Academy promotion check (Phase 7: AI youth promotion pipeline)
    if (club.stadium.youthAcademyLevel >= 1 && squad.length < 26 && rng.rand() < 0.35) {
      const rookiePos = pickNeededPosition(squad, rng);
      const levelBonus = club.stadium.youthAcademyLevel === 3 ? 1 : club.stadium.youthAcademyLevel === 2 ? 0.5 : 0;
      const rookieStr = Math.min(7, Math.floor(targetStr * 0.75 + levelBonus));
      const rookie = generatePlayer(club.id, rookiePos, rookieStr, rng.randInt(17, 19), rng);
      rookie.talent = rng.rand() < 0.3 ? 4 : 3;
      rookie.contractYears = 3;
      nextPlayers[rookie.id] = rookie;
      squad.push(rookie);
      squadChanged = true;
    }

    // 1. Ensure required positional minimums (if squad still has headroom below max 28)
    const ensureGroup = (group: 'TW' | 'ABW' | 'MF' | 'STU', minCount: number, posPool: Position[]) => {
      while (squad.filter((p) => getPositionGroup(p.position) === group).length < minCount && squad.length < AI_REALISM_CONFIG.AI_SQUAD_MAX) {
        const rookie = generatePlayer(club.id, rng.pick(posPool), targetStr, rng.randInt(18, 24), rng);
        nextPlayers[rookie.id] = rookie;
        squad.push(rookie);
        squadChanged = true;
      }
    };

    ensureGroup('TW', AI_REALISM_CONFIG.MIN_GOALKEEPERS, ['TW']);
    ensureGroup('ABW', AI_REALISM_CONFIG.MIN_DEFENDERS, ['IV', 'LV', 'RV']);
    ensureGroup('MF', AI_REALISM_CONFIG.MIN_MIDFIELDERS, ['DM', 'ZM', 'OM', 'LA', 'RA']);
    ensureGroup('STU', AI_REALISM_CONFIG.MIN_FORWARDS, ['ST']);

    // 2. Fill up to minimum squad size 18
    while (squad.length < AI_REALISM_CONFIG.AI_SQUAD_MIN) {
      const pos = pickNeededPosition(squad, rng);
      const rookie = generatePlayer(club.id, pos, targetStr, rng.randInt(18, 25), rng);
      nextPlayers[rookie.id] = rookie;
      squad.push(rookie);
      squadChanged = true;
    }

    // 3. Trim excess players above max squad size 28 without breaking positional minimums
    if (squad.length > AI_REALISM_CONFIG.AI_SQUAD_MAX) {
      const sortedWeakest = [...squad].sort((a, b) => a.strength - b.strength || b.age - a.age);
      for (const candidate of sortedWeakest) {
        if (squad.length <= AI_REALISM_CONFIG.AI_SQUAD_MAX) break;
        const grp = getPositionGroup(candidate.position);
        const grpCount = squad.filter((p) => getPositionGroup(p.position) === grp).length;
        const minForGrp =
          grp === 'TW'
            ? AI_REALISM_CONFIG.MIN_GOALKEEPERS
            : grp === 'ABW'
            ? AI_REALISM_CONFIG.MIN_DEFENDERS
            : grp === 'MF'
            ? AI_REALISM_CONFIG.MIN_MIDFIELDERS
            : AI_REALISM_CONFIG.MIN_FORWARDS;
        if (grpCount <= minForGrp) continue;

        nextPlayers[candidate.id] = {
          ...candidate,
          clubId: null,
          onTransferList: true,
        };
        squad = squad.filter((p) => p.id !== candidate.id);
        squadChanged = true;
      }
    }

    // Refresh tactics only if squad changed or any current starter slot is invalid/unavailable
    const squadSet = new Set(squad.map((p) => p.id));
    const hasValidLineup =
      club.tactics.lineupIds.length === 11 &&
      club.tactics.lineupIds.every((id) => {
        if (!id || !squadSet.has(id)) return false;
        const p = nextPlayers[id];
        return Boolean(p && p.injuredWeeks === 0 && p.suspendedMatches === 0);
      });

    if (squadChanged || !hasValidLineup) {
      const picked = autoPickLineup(squad, club.tactics.formation);
      nextClubs[club.id] = {
        ...club,
        tactics: {
          ...picked,
          mentality: club.tactics.mentality,
          effort: club.tactics.effort,
          offsideTrap: club.tactics.offsideTrap,
          pressing: club.tactics.pressing,
        },
      };
    }
  });

  return {
    ...state,
    clubs: nextClubs,
    players: nextPlayers,
  };
}

export function processAiTransfers(state: GameState, rng: RNG = getRNG()): GameState {
  const window = isTransferWindowOpen(state);
  if (!window) return state;

  let curState = enforceAiSquadLimits(state, rng);
  const nextPlayers = { ...curState.players };
  const newNews: NewsItem[] = [...curState.news];
  const currentWeek = curState.calendar[curState.weekIndex]?.week ?? curState.weekIndex + 1;

  // Build O(1) squad lookup once
  const squadsByClub: Record<string, Player[]> = {};
  const freeAgents: Player[] = [];
  let listedCount = 0;

  Object.values(nextPlayers).forEach((p) => {
    if (p.clubId === null) {
      freeAgents.push(p);
    } else {
      if (!squadsByClub[p.clubId]) squadsByClub[p.clubId] = [];
      squadsByClub[p.clubId].push(p);
      if (p.onTransferList && p.clubId !== curState.userClubId) listedCount += 1;
    }
  });

  // Keep a healthy pool of free agents across multi-season careers
  const allPos: Position[] = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
  if (freeAgents.length < AI_REALISM_CONFIG.MIN_FREE_AGENTS_POOL) {
    const missing = AI_REALISM_CONFIG.MIN_FREE_AGENTS_POOL - freeAgents.length;
    for (let i = 0; i < missing; i++) {
      const pos = rng.pick(allPos);
      const str = rng.rand() < 0.25 ? rng.randInt(7, 9) : rng.randInt(5, 7);
      const fa = generatePlayer(null, pos, str, rng.randInt(19, 31), rng);
      fa.onTransferList = true;
      nextPlayers[fa.id] = fa;
      freeAgents.push(fa);
    }
  }

  // Ensure AI clubs list surplus players during transfer windows
  if (listedCount < 18) {
    const aiClubsAll = Object.values(curState.clubs).filter((c) => !c.isAmateur && c.id !== curState.userClubId);
    aiClubsAll.forEach((c) => {
      const squad = squadsByClub[c.id] ?? [];
      if (squad.length >= 22) {
        const candidate = [...squad]
          .filter((p) => !c.tactics.lineupIds.includes(p.id) && !p.onTransferList)
          .sort((a, b) => a.strength - b.strength)[0];
        if (candidate) {
          const updated = {
            ...candidate,
            onTransferList: true,
            askingPrice: Math.max(50000, Math.round((candidate.marketValue * 1.08) / 10000) * 10000),
          };
          nextPlayers[candidate.id] = updated;
          squadsByClub[c.id] = squad.map((sp) => (sp.id === updated.id ? updated : sp));
        }
      }
    });
  }

  curState = {
    ...curState,
    players: nextPlayers,
  };

  // Pre-build market candidate pool (free agents + listed/surplus AI players)
  const marketPool: Player[] = Object.values(nextPlayers).filter((p) => {
    if (p.injuredWeeks > 0) return false;
    if (p.clubId === null) return true;
    if (p.clubId === curState.userClubId || curState.clubs[p.clubId]?.isAmateur) return false;
    const sellerSquad = squadsByClub[p.clubId] ?? [];
    return p.onTransferList || sellerSquad.length >= 23;
  });

  const maxTransfers =
    window === 'SOMMER' ? AI_REALISM_CONFIG.AI_TRANSFERS_PER_WEEK_SUMMER : AI_REALISM_CONFIG.AI_TRANSFERS_PER_WEEK_WINTER;

  const aiClubs = rng.shuffle(
    Object.values(curState.clubs).filter((c) => !c.isAmateur && c.id !== curState.userClubId && !c.transferBan)
  );

  let transfersDone = 0;

  for (const rawBuyer of aiClubs) {
    if (transfersDone >= maxTransfers) break;
    const buyer = curState.clubs[rawBuyer.id];
    if (!buyer) continue;

    const buyerSquad = squadsByClub[buyer.id] ?? [];
    if (buyerSquad.length >= AI_REALISM_CONFIG.AI_SQUAD_MAX) continue;

    const reserve =
      buyer.league === 1 ? AI_REALISM_CONFIG.AI_RESERVE_BALANCE_L1 : AI_REALISM_CONFIG.AI_RESERVE_BALANCE_L2;
    const spendableBudget = Math.max(0, buyer.balance - reserve);

    // Determine positional need or squad size need
    const twCount = buyerSquad.filter((p) => getPositionGroup(p.position) === 'TW').length;
    const abwCount = buyerSquad.filter((p) => getPositionGroup(p.position) === 'ABW').length;
    const mfCount = buyerSquad.filter((p) => getPositionGroup(p.position) === 'MF').length;
    const stuCount = buyerSquad.filter((p) => getPositionGroup(p.position) === 'STU').length;

    let desiredGroup: 'TW' | 'ABW' | 'MF' | 'STU' | null = null;
    if (twCount < 3) desiredGroup = 'TW';
    else if (abwCount < 6) desiredGroup = 'ABW';
    else if (mfCount < 6) desiredGroup = 'MF';
    else if (stuCount < 3) desiredGroup = 'STU';
    else if (buyerSquad.length < 21 || spendableBudget > 2500000) {
      desiredGroup = rng.pick(['ABW', 'MF', 'STU'] as const);
    }

    if (!desiredGroup) continue;
    if (buyerSquad.length >= 24 && spendableBudget < 1500000) continue;
    if (buyerSquad.length >= 20 && rng.rand() > 0.45) continue;

    const buyerAvgStrength =
      buyerSquad.reduce((s, p) => s + p.strength, 0) / Math.max(1, buyerSquad.length);
    const minStr = Math.max(4, Math.floor(buyerAvgStrength - 1));
    const maxStr = buyer.league === 1 ? 12 : 8;
    const grpMin =
      desiredGroup === 'TW'
        ? AI_REALISM_CONFIG.MIN_GOALKEEPERS
        : desiredGroup === 'ABW'
        ? AI_REALISM_CONFIG.MIN_DEFENDERS
        : desiredGroup === 'MF'
        ? AI_REALISM_CONFIG.MIN_MIDFIELDERS
        : AI_REALISM_CONFIG.MIN_FORWARDS;

    const candidates = marketPool.filter((p) => {
      const liveP = curState.players[p.id];
      if (!liveP || liveP.clubId === buyer.id || liveP.clubId === curState.userClubId) return false;
      if (getPositionGroup(liveP.position) !== desiredGroup) return false;
      if (liveP.strength < minStr || liveP.strength > maxStr) return false;
      if (liveP.clubId === null) return true;

      const sellerSquad = squadsByClub[liveP.clubId] ?? [];
      if (sellerSquad.length <= AI_REALISM_CONFIG.AI_SQUAD_MIN) return false;
      const sellerGrpCount = sellerSquad.filter((sp) => getPositionGroup(sp.position) === desiredGroup).length;
      if (sellerGrpCount <= grpMin) return false;
      if (!liveP.onTransferList && sellerSquad.length < 23) return false;
      return spendableBudget >= liveP.askingPrice * 0.9;
    });

    if (candidates.length === 0) continue;

    const topCandidates = [...candidates]
      .sort((a, b) => b.strength - a.strength || a.askingPrice - b.askingPrice)
      .slice(0, 5);
    const pickedCandidate = rng.pick(topCandidates);
    const target = curState.players[pickedCandidate.id];
    if (!target) continue;

    const sellerId = target.clubId;
    const fee =
      sellerId === null
        ? 0
        : Math.min(
            spendableBudget,
            Math.max(50000, Math.round((target.askingPrice * (0.92 + rng.rand() * 0.14)) / 10000) * 10000)
          );

    if (sellerId !== null && fee > spendableBudget) continue;

    if (fee > 0) {
      curState = postFinance(curState, {
        category: 'TRANSFERS',
        amount: -fee,
        label: `KI-Transfer: ${getPlayerFullName(target)}`,
        clubId: buyer.id,
      });
      if (sellerId) {
        curState = postFinance(curState, {
          category: 'TRANSFERS',
          amount: fee,
          label: `KI-Verkauf: ${getPlayerFullName(target)}`,
          clubId: sellerId,
        });
      }
    }

    const updatedClubs = { ...curState.clubs };
    const updatedPlayers = { ...curState.players };

    if (sellerId && updatedClubs[sellerId]) {
      const seller = updatedClubs[sellerId];
      const sellerSquadAfter = (squadsByClub[sellerId] ?? []).filter((p) => p.id !== target.id);
      squadsByClub[sellerId] = sellerSquadAfter;
      const pickedSellerTactics = autoPickLineup(sellerSquadAfter, seller.tactics.formation);
      updatedClubs[sellerId] = {
        ...seller,
        tactics: {
          ...pickedSellerTactics,
          mentality: seller.tactics.mentality,
          effort: seller.tactics.effort,
          offsideTrap: seller.tactics.offsideTrap,
          pressing: seller.tactics.pressing,
        },
      };
    }

    const transferredPlayer: Player = {
      ...target,
      clubId: buyer.id,
      onTransferList: false,
      contractYears: rng.randInt(2, 4),
      morale: Math.min(100, target.morale + 6),
      askingPrice: Math.max(50000, Math.round((target.marketValue * (1.05 + rng.rand() * 0.18)) / 10000) * 10000),
    };
    updatedPlayers[target.id] = transferredPlayer;

    const buyerSquadAfter = [...buyerSquad, transferredPlayer];
    squadsByClub[buyer.id] = buyerSquadAfter;
    const pickedBuyerTactics = autoPickLineup(buyerSquadAfter, buyer.tactics.formation);
    updatedClubs[buyer.id] = {
      ...updatedClubs[buyer.id],
      tactics: {
        ...pickedBuyerTactics,
        mentality: buyer.tactics.mentality,
        effort: buyer.tactics.effort,
        offsideTrap: buyer.tactics.offsideTrap,
        pressing: buyer.tactics.pressing,
      },
    };

    const sellerName = sellerId ? curState.clubs[sellerId]?.name ?? 'Ligakonkurrent' : 'Vereinslos';
    const isTopTransfer =
      fee >= AI_REALISM_CONFIG.AI_TOP_TRANSFER_FEE_NEWS ||
      target.strength >= AI_REALISM_CONFIG.AI_TOP_TRANSFER_STRENGTH_NEWS;

    if (isTopTransfer) {
      newNews.unshift({
        id: `news_aitr_${target.id}_${currentWeek}_${rng.rand().toString(36).slice(2, 6)}`,
        season: curState.season,
        week: currentWeek,
        category: 'TRANSFER',
        title: `Top-Transfer: ${getPlayerFullName(target)} zu ${buyer.shortName}`,
        body: `${buyer.name} verpflichtet ${getPlayerFullName(target)} (${target.position}, Stärke ${target.strength}) ${
          fee > 0 ? `für ${fee.toLocaleString('de-DE')} € von ${sellerName}` : 'ablösefrei'
        }.`,
        important: fee >= 4000000,
      });
    }

    curState = {
      ...curState,
      clubs: updatedClubs,
      players: updatedPlayers,
      news: newNews.slice(0, 60),
    };
    transfersDone += 1;
  }

  return enforceAiSquadLimits(curState, rng);
}

export function startNegotiation(player: Player, userClubTransferBan?: boolean): NegotiationState {
  if (userClubTransferBan) {
    return {
      player,
      clubFeeOffer: 0,
      salaryOffer: 0,
      contractYears: 1,
      mood: 0,
      round: 1,
      status: 'WALKED_AWAY',
      feedback: 'Transfersperre: Wegen Überschuldung darf Ihr Verein derzeit keine Spieler verpflichten.',
    };
  }

  const isFreeAgent = !player.clubId;
  const initialFee = isFreeAgent ? 0 : Math.round((player.askingPrice * 0.95) / 10000) * 10000;
  const initialSalary = Math.round((player.salary * 1.08) / 500) * 500;

  return {
    player,
    clubFeeOffer: initialFee,
    salaryOffer: initialSalary,
    contractYears: 3,
    mood: 76,
    round: 1,
    status: 'ACTIVE',
    feedback: isFreeAgent
      ? `${getPlayerFullName(player)} ist ablösefrei und zeigt Interesse an einem Wechsel zu Ihrem Verein.`
      : `Der Berater von ${getPlayerFullName(player)} und sein aktueller Club sind gesprächsbereit.`,
  };
}

export function submitNegotiationOffer(
  neg: NegotiationState,
  feeOffer: number,
  salaryOffer: number,
  contractYears: number,
  userClubLeague: 1 | 2 | 0,
  userClubReputation: number
): NegotiationState {
  const p = neg.player;
  const isFreeAgent = !p.clubId;
  const targetFee = isFreeAgent ? 0 : p.askingPrice;

  // Player demands slightly higher wage for 1. Liga or higher reputation clubs, or refuses if strength >= 9 for small 2. Liga club
  if (userClubLeague === 2 && p.strength >= 10 && userClubReputation < 75) {
    return {
      ...neg,
      mood: 0,
      status: 'WALKED_AWAY',
      feedback: `${getPlayerFullName(p)} sieht seine sportliche Perspektive aktuell leider nur in der 1. Liga.`,
    };
  }

  const desiredSalary = Math.round((p.salary * (1.05 + (p.talent >= 4 ? 0.08 : 0))) / 500) * 500;
  const feeRatio = isFreeAgent ? 1.05 : targetFee > 0 ? feeOffer / targetFee : 1;
  const salaryRatio = desiredSalary > 0 ? salaryOffer / desiredSalary : 1;

  // Acceptance threshold
  if (feeRatio >= 0.98 && salaryRatio >= 0.96) {
    return {
      ...neg,
      clubFeeOffer: feeOffer,
      salaryOffer,
      contractYears,
      mood: 100,
      status: 'ACCEPTED',
      feedback: `Handschlag! ${getPlayerFullName(p)} unterschreibt für ${contractYears} Jahre in Ihrem Taktik-Studio.`,
    };
  }

  // Evaluate mood drop
  let moodPenalty = 0;
  const hints: string[] = [];

  if (!isFreeAgent && feeRatio < 0.85) {
    moodPenalty += 28;
    hints.push(`Die Ablöse liegt deutlich unter den Vorstellungen (ca. ${(targetFee / 1000).toFixed(0)} Tsd. €)`);
  } else if (!isFreeAgent && feeRatio < 0.98) {
    moodPenalty += 14;
    hints.push('Bei der Ablöse müssen Sie noch etwas nachbessern');
  }

  if (salaryRatio < 0.84) {
    moodPenalty += 26;
    hints.push(`Das Wochengehalt reicht nicht (Wunsch: ca. ${desiredSalary.toLocaleString('de-DE')} €)`);
  } else if (salaryRatio < 0.96) {
    moodPenalty += 12;
    hints.push('Beim Gehalt fehlt noch ein letzter Schritt');
  }

  if (contractYears === 1 && p.age <= 24) {
    moodPenalty += 8;
    hints.push('Ein junger Spieler bevorzugt mindestens 2–3 Jahre Vertragslaufzeit');
  }

  const nextMood = Math.max(0, neg.mood - moodPenalty);
  if (nextMood <= 0 || neg.round >= 4) {
    return {
      ...neg,
      clubFeeOffer: feeOffer,
      salaryOffer,
      contractYears,
      mood: 0,
      status: 'WALKED_AWAY',
      feedback: `Die Verhandlungen sind geplatzt! Der Berater von ${getPlayerFullName(p)} packt seine Akten zusammen.`,
    };
  }

  return {
    ...neg,
    clubFeeOffer: feeOffer,
    salaryOffer,
    contractYears,
    mood: nextMood,
    round: neg.round + 1,
    status: 'ACTIVE',
    feedback: hints.join('. ') + '.',
  };
}

export function finalizePlayerPurchase(
  state: GameState,
  playerId: string,
  fee: number,
  newSalary: number,
  contractYears: number,
  rng: RNG = getRNG()
): GameState {
  const player = state.players[playerId];
  const userClub = state.clubs[state.userClubId];
  if (!player || !userClub || userClub.transferBan || userClub.balance < fee) return state;

  let stateAfterFinance = postFinance(state, {
    category: 'TRANSFERS',
    amount: -fee,
    label: `Spielerkauf: ${getPlayerFullName(player)}`,
  });

  if (player.clubId && stateAfterFinance.clubs[player.clubId] && fee > 0) {
    stateAfterFinance = postFinance(stateAfterFinance, {
      category: 'TRANSFERS',
      amount: fee,
      label: `Spielerverkauf: ${getPlayerFullName(player)}`,
      clubId: player.clubId,
    });
  }

  const nextClubs = { ...stateAfterFinance.clubs };
  const nextPlayers = { ...stateAfterFinance.players };

  if (player.clubId && nextClubs[player.clubId]) {
    const seller = nextClubs[player.clubId];
    nextClubs[seller.id] = {
      ...seller,
      tactics: {
        ...seller.tactics,
        lineupIds: seller.tactics.lineupIds.map((id) => (id === player.id ? null : id)),
        captainId: seller.tactics.captainId === player.id ? null : seller.tactics.captainId,
        penaltyTakerId: seller.tactics.penaltyTakerId === player.id ? null : seller.tactics.penaltyTakerId,
        freeKickTakerId: seller.tactics.freeKickTakerId === player.id ? null : seller.tactics.freeKickTakerId,
        cornerTakerId: seller.tactics.cornerTakerId === player.id ? null : seller.tactics.cornerTakerId,
      },
    };
  }

  nextPlayers[player.id] = {
    ...player,
    clubId: userClub.id,
    salary: newSalary,
    contractYears,
    onTransferList: false,
    morale: Math.min(100, player.morale + 10),
  };

  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;
  const updatedState: GameState = {
    ...stateAfterFinance,
    clubs: nextClubs,
    players: nextPlayers,
    news: [
      {
        id: `news_buy_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'TRANSFER' as const,
        title: `Neuzugang perfekt: ${getPlayerFullName(player)}`,
        body: `${getPlayerFullName(player)} (${player.position}, Stärke ${player.strength}) wechselt ${
          fee > 0 ? `für ${fee.toLocaleString('de-DE')} € ` : 'ablösefrei '
        }zu ${userClub.name}.`,
        important: true,
      },
      ...stateAfterFinance.news,
    ].slice(0, 60),
  };

  return enforceAiSquadLimits(updatedState, rng);
}

export function sellUserPlayer(
  state: GameState,
  playerId: string,
  agreedPrice: number,
  rng: RNG = getRNG()
): GameState {
  const player = state.players[playerId];
  const userClub = state.clubs[state.userClubId];
  if (!player || player.clubId !== userClub.id) return state;

  const squadCounts: Record<string, number> = {};
  Object.values(state.players).forEach((p) => {
    if (p.clubId) squadCounts[p.clubId] = (squadCounts[p.clubId] ?? 0) + 1;
  });

  const aiBuyers = Object.values(state.clubs).filter(
    (c) => !c.isAmateur && c.id !== userClub.id && (squadCounts[c.id] ?? 0) < AI_REALISM_CONFIG.AI_SQUAD_MAX
  );
  const topBuyers = aiBuyers.sort((a, b) => b.balance - a.balance).slice(0, Math.min(8, aiBuyers.length));
  const buyer = topBuyers.length > 0 ? rng.pick(topBuyers) : undefined;
  if (!buyer) return state;

  let stateAfterFinance = postFinance(state, {
    category: 'TRANSFERS',
    amount: agreedPrice,
    label: `Spielerverkauf: ${getPlayerFullName(player)}`,
  });

  stateAfterFinance = postFinance(stateAfterFinance, {
    category: 'TRANSFERS',
    amount: -agreedPrice,
    label: `Spielerkauf: ${getPlayerFullName(player)}`,
    clubId: buyer.id,
  });

  const nextClubs = { ...stateAfterFinance.clubs };
  const nextPlayers = { ...stateAfterFinance.players };
  const updatedUserClub = nextClubs[state.userClubId];

  nextClubs[userClub.id] = {
    ...updatedUserClub,
    tactics: {
      ...updatedUserClub.tactics,
      lineupIds: updatedUserClub.tactics.lineupIds.map((id) => (id === player.id ? null : id)),
      captainId: updatedUserClub.tactics.captainId === player.id ? null : updatedUserClub.tactics.captainId,
      penaltyTakerId: updatedUserClub.tactics.penaltyTakerId === player.id ? null : updatedUserClub.tactics.penaltyTakerId,
      freeKickTakerId: updatedUserClub.tactics.freeKickTakerId === player.id ? null : updatedUserClub.tactics.freeKickTakerId,
      cornerTakerId: updatedUserClub.tactics.cornerTakerId === player.id ? null : updatedUserClub.tactics.cornerTakerId,
    },
  };

  nextPlayers[player.id] = {
    ...player,
    clubId: buyer.id,
    onTransferList: false,
  };

  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;
  return {
    ...stateAfterFinance,
    clubs: nextClubs,
    players: nextPlayers,
    news: [
      {
        id: `news_sell_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'TRANSFER' as const,
        title: `Abgang: ${getPlayerFullName(player)} zu ${buyer.name}`,
        body: `Der Transfer bringt ${agreedPrice.toLocaleString('de-DE')} € in die Vereinskasse.`,
      },
      ...stateAfterFinance.news,
    ].slice(0, 60),
  };
}

export function renewPlayerContract(
  state: GameState,
  playerId: string,
  newSalary: number,
  years: number
): GameState {
  const player = state.players[playerId];
  if (!player) return state;
  const nextPlayers = {
    ...state.players,
    [playerId]: {
      ...player,
      salary: newSalary,
      contractYears: years,
      morale: Math.min(100, player.morale + 8),
    },
  };
  return {
    ...state,
    players: nextPlayers,
  };
}
