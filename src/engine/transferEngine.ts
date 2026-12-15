import { getPlayerFullName } from '../data/database';
import { GameState, Player } from '../types/game';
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
  contractYears: number
): GameState {
  const player = state.players[playerId];
  const userClub = state.clubs[state.userClubId];
  if (!player || !userClub || userClub.transferBan || userClub.balance < fee) return state;

  const stateAfterFinance = postFinance(state, {
    category: 'TRANSFERS',
    amount: -fee,
    label: `Spielerkauf: ${getPlayerFullName(player)}`,
  });

  const nextClubs = { ...stateAfterFinance.clubs };
  const nextPlayers = { ...stateAfterFinance.players };

  if (player.clubId && nextClubs[player.clubId]) {
    const seller = nextClubs[player.clubId];
    nextClubs[seller.id] = {
      ...seller,
      balance: seller.balance + fee,
      tactics: {
        ...seller.tactics,
        lineupIds: seller.tactics.lineupIds.map((id) => (id === player.id ? null : id)),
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
  return {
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
}

export function sellUserPlayer(state: GameState, playerId: string, agreedPrice: number): GameState {
  const player = state.players[playerId];
  const userClub = state.clubs[state.userClubId];
  if (!player || player.clubId !== userClub.id) return state;

  const aiBuyers = Object.values(state.clubs).filter((c) => !c.isAmateur && c.id !== userClub.id);
  const buyer = aiBuyers.sort((a, b) => b.balance - a.balance)[Math.floor(Math.random() * Math.min(8, aiBuyers.length))];
  if (!buyer) return state;

  const stateAfterFinance = postFinance(state, {
    category: 'TRANSFERS',
    amount: agreedPrice,
    label: `Spielerverkauf: ${getPlayerFullName(player)}`,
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

  nextClubs[buyer.id] = {
    ...buyer,
    balance: buyer.balance - agreedPrice,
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
