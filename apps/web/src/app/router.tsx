import { PERMISSIONS } from '@ai-preneur/shared';
import { createBrowserRouter, Navigate } from 'react-router';

import {
  HomeRedirect,
  RedirectIfAuthenticated,
  RequireAuth,
  RequirePermission,
} from '../components/auth/guards';
import { AppLayout } from '../components/layout/AppLayout';
import { BankIdeaCreatePage } from '../pages/bank-idea/BankIdeaCreatePage';
import { BankIdeaDetailPage } from '../pages/bank-idea/BankIdeaDetailPage';
import { BankIdeaListPage } from '../pages/bank-idea/BankIdeaListPage';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PmInboxPage } from '../pages/pm-hq/PmInboxPage';
import { PmProjectCreatePage } from '../pages/pm-hq/PmProjectCreatePage';
import { PmProjectDetailPage } from '../pages/pm-hq/PmProjectDetailPage';
import { PmProjectListPage } from '../pages/pm-hq/PmProjectListPage';
import { ProfilePage } from '../pages/ProfilePage';
import { RoleEditPage } from '../pages/roles/RoleEditPage';
import { RolesPage } from '../pages/roles/RolesPage';
import { BackupPage } from '../pages/system/BackupPage';
import { StoragePage } from '../pages/system/StoragePage';
import { AdminDetailPage } from '../pages/social/admin/AdminDetailPage';
import { AdminListPage } from '../pages/social/admin/AdminListPage';
import { AdminSettingsPage } from '../pages/social/admin/AdminSettingsPage';
import { AudienceInsightPage } from '../pages/social/analysis/AudienceInsightPage';
import { DataCollectionDetailPage } from '../pages/social/analysis/DataCollectionDetailPage';
import { DataCollectionListPage } from '../pages/social/analysis/DataCollectionListPage';
import { BatchDetailPage } from '../pages/social/BatchDetailPage';
import { PerformanceDetailPage } from '../pages/social/performance/PerformanceDetailPage';
import { AccountsPage } from '../pages/social/accounts/AccountsPage';
import { BdManagerDetailPage } from '../pages/bd/BdManagerDetailPage';
import { BdManagerListPage } from '../pages/bd/BdManagerListPage';
import { BdSettingsPage } from '../pages/bd/BdSettingsPage';
import { SmManagerDetailPage } from '../pages/social/manager/SmManagerDetailPage';
import { SmManagerListPage } from '../pages/social/manager/SmManagerListPage';
import { SmVideoSettingsPage } from '../pages/social/manager/SmVideoSettingsPage';
import { PerformanceListPage } from '../pages/social/performance/PerformanceListPage';
import { PublisherListPage } from '../pages/social/PublisherListPage';
import { SocialSettingsPage } from '../pages/social/SocialSettingsPage';
import { UsersPage } from '../pages/users/UsersPage';

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <RedirectIfAuthenticated>
        <LoginPage />
      </RedirectIfAuthenticated>
    ),
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      {
        path: 'dashboard',
        element: (
          <RequirePermission permission={PERMISSIONS.DASHBOARD_VIEW}>
            <DashboardPage />
          </RequirePermission>
        ),
      },
      { path: 'profile', element: <ProfilePage /> },
      {
        path: 'bank-idea',
        element: (
          <RequirePermission permission={PERMISSIONS.BANK_IDEA_VIEW}>
            <BankIdeaListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'bank-idea/baru',
        element: (
          <RequirePermission permission={PERMISSIONS.BANK_IDEA_MANAGE}>
            <BankIdeaCreatePage />
          </RequirePermission>
        ),
      },
      {
        path: 'bank-idea/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.BANK_IDEA_VIEW}>
            <BankIdeaDetailPage />
          </RequirePermission>
        ),
      },
      { path: 'pm-hq', element: <Navigate to="/pm-hq/projects" replace /> },
      {
        path: 'pm-hq/projects',
        element: (
          <RequirePermission permission={PERMISSIONS.PM_HQ_VIEW}>
            <PmProjectListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'pm-hq/projects/baru',
        element: (
          <RequirePermission permission={PERMISSIONS.PM_HQ_MANAGE}>
            <PmProjectCreatePage />
          </RequirePermission>
        ),
      },
      {
        path: 'pm-hq/projects/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.PM_HQ_VIEW}>
            <PmProjectDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'pm-hq/inbox',
        element: (
          <RequirePermission permission={PERMISSIONS.PM_HQ_VIEW}>
            <PmInboxPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/accounts',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_PUBLISHER_VIEW}>
            <AccountsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'bd/manager',
        element: (
          <RequirePermission permission={PERMISSIONS.BD_MANAGER_VIEW}>
            <BdManagerListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'bd/manager/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.BD_MANAGER_VIEW}>
            <BdManagerDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'bd/settings',
        element: (
          <RequirePermission permission={PERMISSIONS.BD_MANAGER_VIEW}>
            <BdSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/manager',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_MANAGER_VIEW}>
            <SmManagerListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/manager/:projectId',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_MANAGER_VIEW}>
            <SmManagerDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/manager/:projectId/video',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_MANAGER_VIEW}>
            <SmVideoSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/publisher',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_PUBLISHER_VIEW}>
            <PublisherListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/publisher/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_PUBLISHER_VIEW}>
            <BatchDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/performance',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_PERFORMANCE_VIEW}>
            <PerformanceListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/performance/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_PERFORMANCE_VIEW}>
            <PerformanceDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/admin',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_ADMIN_VIEW}>
            <AdminListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/admin/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_ADMIN_VIEW}>
            <AdminDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/admin/:id/pengaturan',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_ADMIN_VIEW}>
            <AdminSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/analysis',
        element: <Navigate to="/social/analysis/collection" replace />,
      },
      {
        path: 'social/analysis/collection',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_ANALYSIS_VIEW}>
            <DataCollectionListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/analysis/collection/:id',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_ANALYSIS_VIEW}>
            <DataCollectionDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/analysis/insight',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_ANALYSIS_VIEW}>
            <AudienceInsightPage />
          </RequirePermission>
        ),
      },
      {
        path: 'social/settings',
        element: (
          <RequirePermission permission={PERMISSIONS.SOCIAL_SETTINGS_MANAGE}>
            <SocialSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'users',
        element: (
          <RequirePermission permission={PERMISSIONS.USERS_VIEW}>
            <UsersPage />
          </RequirePermission>
        ),
      },
      {
        path: 'roles',
        element: (
          <RequirePermission permission={PERMISSIONS.ROLES_VIEW}>
            <RolesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'roles/new',
        element: (
          <RequirePermission permission={PERMISSIONS.ROLES_MANAGE}>
            <RoleEditPage />
          </RequirePermission>
        ),
      },
      {
        path: 'roles/:id/edit',
        element: (
          <RequirePermission permission={PERMISSIONS.ROLES_MANAGE}>
            <RoleEditPage />
          </RequirePermission>
        ),
      },
      {
        path: 'system/storage',
        element: (
          <RequirePermission permission={PERMISSIONS.SYSTEM_STORAGE_MANAGE}>
            <StoragePage />
          </RequirePermission>
        ),
      },
      {
        path: 'system/backup',
        element: (
          <RequirePermission permission={PERMISSIONS.SYSTEM_BACKUP_MANAGE}>
            <BackupPage />
          </RequirePermission>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
