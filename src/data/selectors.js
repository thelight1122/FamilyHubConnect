import { paths } from '../config/routes';
import { getOrbForRoute } from '../pod';
import { emptyFinance, emptySports } from './liveData';

export const familyName = 'Family Hub';

export const currentMember = {
  id: null,
  name: 'Family Member',
  role: 'adult',
  wallet: 0,
  points: 0,
  avatar: '',
};

export const dashboardSchedule = [];

export const dashboardQuickActions = [
  { label: 'Finance', icon: 'account_balance_wallet', path: paths.finance, color: 'text-primary bg-primary/10' },
  { label: 'Sports', icon: 'sports_soccer', path: paths.sports, color: 'text-green-600 bg-green-50' },
  { label: 'Pet Hub', icon: 'pets', path: paths.morePets, color: 'text-amber-500 bg-amber-50' },
  { label: 'Reflection Request', icon: 'balance', path: paths.moreCourt, color: 'text-violet-500 bg-violet-50' },
].map((action) => ({
  ...action,
  orbId: getOrbForRoute(action.path)?.id ?? null,
}));

export const financeTools = [
  { label: 'Allowance', icon: 'payments', color: 'text-primary bg-primary/10', path: null },
  { label: 'Savings Goals', icon: 'savings', color: 'text-green-600 bg-green-50', path: null },
  { label: 'Family Bank', icon: 'account_balance', color: 'text-violet-600 bg-violet-50', path: paths.financeLoan },
  { label: 'Market Sim', icon: 'show_chart', color: 'text-orange-500 bg-orange-50', path: paths.financeMarket },
];

export const walletMembers = [];

export const maxWalletBalance = Math.max(...walletMembers.map((member) => member.wallet), 1);

export const moreFeatures = [
  { label: 'Avatar Studio', route: paths.moreAvatar, icon: 'face', icon3d: 'family', bg: 'bg-rose-50', color: 'text-rose-500' },
  { label: 'Digital Desk', route: paths.moreDesk, icon: 'school', icon3d: 'desk', bg: 'bg-sky-50', color: 'text-sky-600' },
  { label: 'Meal Planner', route: paths.moreMeals, icon: 'restaurant', icon3d: 'meals', bg: 'bg-orange-50', color: 'text-orange-600' },
  { label: 'Family Map', route: paths.moreMap, icon: 'location_on', icon3d: 'map', bg: 'bg-emerald-50', color: 'text-emerald-600' },
  { label: 'Family Bank', route: paths.financeBank, icon: 'account_balance', icon3d: 'bank', bg: 'bg-violet-50', color: 'text-violet-600' },
  { label: 'Allowance Wallet', route: paths.finance, icon: 'account_balance_wallet', icon3d: 'wallet', bg: 'bg-violet-50', color: 'text-violet-600' },
  { label: 'Assistant', route: paths.moreAssistant, icon: 'smart_toy', icon3d: 'assistant', bg: 'bg-primary/10', color: 'text-primary' },
  { label: 'Family Constitution', route: paths.moreConstitution, icon: 'gavel', icon3d: 'constitution', bg: 'bg-violet-50', color: 'text-violet-600' },
  { label: 'Family Timeline', route: paths.moreTimeline, icon: 'timeline', icon3d: 'timeline', bg: 'bg-rose-50', color: 'text-rose-500' },
  { label: 'Pet Hub', route: paths.morePets, icon: 'pets', icon3d: 'pets', bg: 'bg-amber-50', color: 'text-amber-500' },
  { label: 'Health HQ', route: paths.moreHealth, icon: 'health_and_safety', icon3d: 'health', bg: 'bg-green-50', color: 'text-green-600' },
  { label: 'Sports Locker', route: paths.sports, icon: 'sports_soccer', icon3d: 'sports', bg: 'bg-emerald-50', color: 'text-emerald-600' },
  { label: 'Family Chat', route: paths.sportsChat, icon: 'forum', icon3d: 'chat', bg: 'bg-rose-50', color: 'text-rose-600' },
  { label: 'Maintenance', route: paths.adultMaintenance, icon: 'handyman', icon3d: 'maintenance', adultOnly: true, bg: 'bg-amber-50', color: 'text-amber-600' },
  { label: 'Transparency', route: paths.moreTransparency, icon: 'visibility', icon3d: 'transparency', adultOnly: true, bg: 'bg-slate-100', color: 'text-slate-600' },
  { label: 'Accountability', route: paths.moreCourt, icon: 'gavel', icon3d: 'court', bg: 'bg-orange-50', color: 'text-orange-500' },
  { label: "Creator's Studio", route: paths.moreCreator, icon: 'auto_fix_high', icon3d: 'creator', bg: 'bg-blue-50', color: 'text-blue-500' },
  { label: 'Family Governance', route: paths.moreGovernance, icon: 'balance', icon3d: 'governance', adultOnly: true, bg: 'bg-indigo-50', color: 'text-indigo-600' },
].map((feature) => ({
  ...feature,
  orbId: getOrbForRoute(feature.route)?.id ?? null,
}));

export const accountItems = [
  { label: 'Customize My Avatar', icon: 'face', route: paths.moreAvatar },
  { label: 'Profile Settings', icon: 'manage_accounts', route: paths.moreFamily },
  { label: 'Invite Family', icon: 'group_add', route: paths.moreFamily },
  { label: 'Subscription', icon: 'workspace_premium', route: paths.moreSubscription, adultOnly: true },
  { label: 'Notifications', icon: 'notifications', route: null, feedback: 'Notifications will appear after your family records live activity.' },
];

export const sportsTeams = emptySports.teams;
export const activeSportsTeam = sportsTeams.find((team) => team.active) ?? sportsTeams[0];
export const sportsContacts = emptySports.contacts;
export const sportsChecklist = emptySports.equipment;
export const sportsSchedule = emptySports.schedule;
export const onlineMembers = sportsContacts.map((contact, index) => ({
  name: contact.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase(),
  color: ['bg-[#4c8ce6]', 'bg-amber-400', 'bg-green-400', 'bg-rose-400'][index % 4],
}));

export const totalFamilySavings = emptyFinance.totalSavings;
