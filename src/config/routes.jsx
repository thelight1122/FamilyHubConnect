import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute';
import MainLayout from '../templates/main/MainLayout';
import { getOrbForRoute, orbIds } from '../pod';
import { paths } from './paths';
export { paths } from './paths';

// Pages load on first visit (code-split); the login page stays in the main bundle.

// Onboarding & Auth
import LoginPage from '../pages/LoginPage';
const InviteFamilyPage = lazy(() => import('../pages/onboarding/InviteFamilyPage'));
const OnboardingRulesPage = lazy(() => import('../pages/onboarding/OnboardingRulesPage'));
const OnboardingSetupPage = lazy(() => import('../pages/onboarding/OnboardingSetupPage'));
const OnboardingValuesPage = lazy(() => import('../pages/onboarding/OnboardingValuesPage'));
const SignUpPage = lazy(() => import('../pages/SignUpPage'));
const PasswordRecoveryPage = lazy(() => import('../pages/PasswordRecoveryPage'));
const JoinPage = lazy(() => import('../pages/JoinPage'));
const FamilyMembersPage = lazy(() => import('../pages/more/FamilyMembersPage'));

// Generic Dash (redirects)
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const MaintenancePage = lazy(() => import('../pages/adult/MaintenancePage'));

// Templates
const ChildDashboard = lazy(() => import('../templates/child/ChildDashboard'));
const AdultDashboard = lazy(() => import('../templates/adult/AdultDashboard'));

// Features
const FinancePage = lazy(() => import('../pages/finance/FinancePage'));
const MarketPage = lazy(() => import('../pages/finance/MarketPage'));
const FamilyBankPage = lazy(() => import('../pages/finance/FamilyBankPage'));
const LoanPage = lazy(() => import('../pages/finance/LoanPage'));
const LoanConfirmationPage = lazy(() => import('../pages/finance/LoanConfirmationPage'));
const ChoresPage = lazy(() => import('../pages/ChoresPage'));
const LockerRoomPage = lazy(() => import('../pages/sports/LockerRoomPage'));
const TeamChatPage = lazy(() => import('../pages/sports/TeamChatPage'));
const MorePage = lazy(() => import('../pages/more/MorePage'));
const FamilyMapPage = lazy(() => import('../pages/more/FamilyMapPage'));
const AvatarStudioPage = lazy(() => import('../pages/more/AvatarStudioPage'));
const ConstitutionPage = lazy(() => import('../pages/more/ConstitutionPage'));
const TimelinePage = lazy(() => import('../pages/more/TimelinePage'));
const PetHubPage = lazy(() => import('../pages/more/PetHubPage'));
const HealthPage = lazy(() => import('../pages/more/HealthPage'));
const AssistantPage = lazy(() => import('../pages/more/AssistantPage'));
const TransparencyPage = lazy(() => import('../pages/more/TransparencyPage'));

// Adult only modules
const CreatorStudioPage = lazy(() => import('../pages/more/CreatorStudioPage'));
const FamilyGovernancePage = lazy(() => import('../pages/more/FamilyGovernancePage'));
const FamilyCourtPage = lazy(() => import('../pages/more/FamilyCourtPage'));
const CalendarPage = lazy(() => import('../pages/calendar/CalendarPage'));
const MealPlannerPage = lazy(() => import('../pages/more/MealPlannerPage'));
const DigitalDeskPage = lazy(() => import('../pages/more/DigitalDeskPage'));
const SubscriptionPage = lazy(() => import('../pages/more/SubscriptionPage'));

// Navigation, in the family's order: Home, Map, Chores, Wallet, Calendar, Family Chat, More
export const childNavTabs = [
  { label: 'Home', icon: 'home', icon3d: 'home', path: paths.childDashboard, match: paths.childDashboard, color: 'bg-sky-500', text: 'text-sky-600', soft: 'bg-sky-50', orbId: orbIds.FAMILY_POD },
  { label: 'Map', icon: 'location_on', icon3d: 'map', path: paths.moreMap, match: paths.moreMap, color: 'bg-emerald-500', text: 'text-emerald-600', soft: 'bg-emerald-50' },
  { label: 'Chores', icon: 'checklist', icon3d: 'chores', path: paths.chores, match: paths.chores, color: 'bg-amber-500', text: 'text-amber-600', soft: 'bg-amber-50', orbId: orbIds.CHORES },
  { label: 'Wallet', icon: 'account_balance_wallet', icon3d: 'wallet', path: paths.finance, match: paths.finance, color: 'bg-violet-500', text: 'text-violet-600', soft: 'bg-violet-50' },
  { label: 'Calendar', icon: 'calendar_month', icon3d: 'calendar', path: paths.calendar, match: paths.calendar, color: 'bg-rose-500', text: 'text-rose-600', soft: 'bg-rose-50' },
  { label: 'Family Chat', icon: 'forum', icon3d: 'chat', path: paths.sportsChat, match: paths.sportsChat, color: 'bg-rose-500', text: 'text-rose-600', soft: 'bg-rose-50' },
  { label: 'More', icon: 'grid_view', icon3d: 'more', path: paths.more, match: paths.more, color: 'bg-violet-500', text: 'text-violet-600', soft: 'bg-violet-50' },
];

export const adultNavTabs = [
  { label: 'Home', icon: 'home', icon3d: 'home', path: paths.adultDashboard, match: paths.adultDashboard, color: 'bg-sky-500', text: 'text-sky-600', soft: 'bg-sky-50', orbId: orbIds.FAMILY_POD },
  { label: 'Map', icon: 'location_on', icon3d: 'map', path: paths.moreMap, match: paths.moreMap, color: 'bg-emerald-500', text: 'text-emerald-600', soft: 'bg-emerald-50' },
  { label: 'Chores', icon: 'checklist', icon3d: 'chores', path: paths.chores, match: paths.chores, color: 'bg-amber-500', text: 'text-amber-600', soft: 'bg-amber-50', orbId: orbIds.CHORES },
  { label: 'Wallet', icon: 'account_balance_wallet', icon3d: 'wallet', path: paths.finance, match: paths.finance, color: 'bg-violet-500', text: 'text-violet-600', soft: 'bg-violet-50' },
  { label: 'Calendar', icon: 'calendar_month', icon3d: 'calendar', path: paths.calendar, match: paths.calendar, color: 'bg-rose-500', text: 'text-rose-600', soft: 'bg-rose-50' },
  { label: 'Family Chat', icon: 'forum', icon3d: 'chat', path: paths.sportsChat, match: paths.sportsChat, color: 'bg-rose-500', text: 'text-rose-600', soft: 'bg-rose-50' },
  { label: 'More', icon: 'grid_view', icon3d: 'more', path: paths.more, match: paths.more, color: 'bg-violet-500', text: 'text-violet-600', soft: 'bg-violet-50' },
];

export const publicRoutes = [
  { path: '/forgot-password', element: <PasswordRecoveryPage /> },
  { path: '/reset-password', element: <PasswordRecoveryPage /> },
  { path: paths.login, element: <LoginPage /> },
  { path: paths.signup, element: <SignUpPage /> },
  { path: paths.join, element: <JoinPage /> },
  { path: paths.invite, element: <InviteFamilyPage /> },
  { path: paths.onboardingSetup, element: <OnboardingSetupPage /> },
  { path: paths.onboardingInvite, element: <InviteFamilyPage /> },
  { path: paths.onboardingValues, element: <OnboardingValuesPage /> },
  { path: paths.onboardingRules, element: <OnboardingRulesPage /> },
];

export const mainLayoutRoute = {
  element: (
    <ProtectedRoute>
      <MainLayout />
    </ProtectedRoute>
  ),
  children: [
    { path: paths.childDashboard, element: <ProtectedRoute allowedRoles={['child']}><ChildDashboard /></ProtectedRoute> },
    { path: paths.adultDashboard, element: <ProtectedRoute allowedRoles={['adult']}><AdultDashboard /></ProtectedRoute> },
    { path: paths.adultMaintenance, element: <ProtectedRoute allowedRoles={['adult']}><MaintenancePage /></ProtectedRoute> },
    
    // Shared features
    { path: paths.finance, element: <FinancePage /> },
    { path: paths.financeMarket, element: <MarketPage /> },
    { path: paths.financeBank, element: <FamilyBankPage /> },
    { path: paths.financeLoan, element: <LoanPage /> },
    { path: paths.financeLoanConfirmation, element: <LoanConfirmationPage /> },
    { path: paths.chores, element: <ChoresPage /> },
    { path: paths.calendar, element: <CalendarPage /> },
    { path: paths.sports, element: <LockerRoomPage /> },
    { path: paths.sportsChat, element: <TeamChatPage /> },
    { path: paths.more, element: <MorePage /> },
    { path: paths.moreMap, element: <FamilyMapPage /> },
    { path: paths.moreAvatar, element: <AvatarStudioPage /> },
    { path: paths.moreAssistant, element: <AssistantPage /> },
    { path: paths.moreConstitution, element: <ConstitutionPage /> },
    { path: paths.moreTimeline, element: <TimelinePage /> },
    { path: paths.morePets, element: <PetHubPage /> },
    { path: paths.moreHealth, element: <HealthPage /> },
    { path: paths.moreMeals, element: <MealPlannerPage /> },
    { path: paths.moreDesk, element: <DigitalDeskPage /> },
    { path: paths.moreSubscription, element: <ProtectedRoute allowedRoles={['adult']}><SubscriptionPage /></ProtectedRoute> },
    { path: paths.moreFamily, element: <FamilyMembersPage /> },
    // Children create and vote too; adults can remove any post (migration 0700).
    { path: paths.moreCreator, element: <CreatorStudioPage /> },
    { path: paths.moreTransparency, element: <ProtectedRoute allowedRoles={['adult']}><TransparencyPage /></ProtectedRoute> },
    { path: paths.moreAppeal, element: <Navigate to={paths.moreCourt} replace /> },
    { path: paths.moreAppealNegotiation, element: <Navigate to={paths.moreCourt} replace /> },
    
    // Role restricted adult modules
    { path: paths.moreAppealReview, element: <ProtectedRoute allowedRoles={['adult']}><Navigate to={paths.moreCourt} replace /></ProtectedRoute> },
    { path: paths.moreGovernance, element: <ProtectedRoute allowedRoles={['adult']}><FamilyGovernancePage /></ProtectedRoute> },
    // Accountability is mutual: children give their accounts too (spec §3).
    { path: paths.moreCourt, element: <ProtectedRoute allowedRoles={['adult', 'child']}><FamilyCourtPage /></ProtectedRoute> },
    { path: paths.moreAppealResolution, element: <ProtectedRoute allowedRoles={['adult']}><Navigate to={paths.moreCourt} replace /></ProtectedRoute> },
  ]
};

// Auto router based on user role 
export const baseProtectedRoutes = [
  { 
    path: paths.dashboard, 
    element: (
      <ProtectedRoute>
        <DashboardPage />
      </ProtectedRoute>
    ) 
  }
];

export const fallbackRoutes = [
  { path: '/', element: <Navigate to={paths.login} replace /> },
  { path: '*', element: <Navigate to={paths.login} replace /> },
];

export const routeOrbAssignments = Object.freeze(
  Object.values(paths).reduce((assignments, route) => {
    const orb = getOrbForRoute(route);
    return orb ? { ...assignments, [route]: orb.id } : assignments;
  }, {}),
);
