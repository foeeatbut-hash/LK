// Клиентский слой API: каждая функция — запрос к серверу кабинета.
// Сама логика и права — на сервере (src/api/local.ts и auth.ts выполняются там).
import type * as Local from './local';
import { rpc } from './http';

export type * from './local';
export { ApiError } from './client';
export { can, isDesigner, isVezaStaff } from './permissions';
export { ROLE_TITLES } from './roles';

/** Демо-вход отключён: пароль не подставляется, переключателя ролей нет. */
export const DEMO_DEFAULT_PASSWORD = '';
export const DEMO_MODE = false;

type Fn<K extends keyof typeof Local> = (typeof Local)[K];

export const fetchAuthOverview: Fn<'fetchAuthOverview'> = (...args) => rpc('fetchAuthOverview', args);
export const fetchCabinetBootstrap: Fn<'fetchCabinetBootstrap'> = (...args) => rpc('fetchCabinetBootstrap', args);
export const switchCurrentUser: Fn<'switchCurrentUser'> = (...args) => rpc('switchCurrentUser', args);
export const fetchPortalCounts: Fn<'fetchPortalCounts'> = (...args) => rpc('fetchPortalCounts', args);
export const createProject: Fn<'createProject'> = (...args) => rpc('createProject', args);
export const createProjectWithData: Fn<'createProjectWithData'> = (...args) => rpc('createProjectWithData', args);
export const updateProject: Fn<'updateProject'> = (...args) => rpc('updateProject', args);
export const saveProjectRooms: Fn<'saveProjectRooms'> = (...args) => rpc('saveProjectRooms', args);
export const saveProjectSystems: Fn<'saveProjectSystems'> = (...args) => rpc('saveProjectSystems', args);
export const archiveProject: Fn<'archiveProject'> = (...args) => rpc('archiveProject', args);
export const transferProjectOrganization: Fn<'transferProjectOrganization'> = (...args) => rpc('transferProjectOrganization', args);
export const deleteProject: Fn<'deleteProject'> = (...args) => rpc('deleteProject', args);
export const saveCalculation: Fn<'saveCalculation'> = (...args) => rpc('saveCalculation', args);
export const applyCalculationToSystem: Fn<'applyCalculationToSystem'> = (...args) => rpc('applyCalculationToSystem', args);
export const archiveCalculation: Fn<'archiveCalculation'> = (...args) => rpc('archiveCalculation', args);
export const detachCalculationFromChain: Fn<'detachCalculationFromChain'> = (...args) => rpc('detachCalculationFromChain', args);
export const createRequestDraft: Fn<'createRequestDraft'> = (...args) => rpc('createRequestDraft', args);
export const updateRequest: Fn<'updateRequest'> = (...args) => rpc('updateRequest', args);
export const deleteRequest: Fn<'deleteRequest'> = (...args) => rpc('deleteRequest', args);
export const sendMessage: Fn<'sendMessage'> = (...args) => rpc('sendMessage', args);
export const markThreadRead: Fn<'markThreadRead'> = (...args) => rpc('markThreadRead', args);
export const markNotificationRead: Fn<'markNotificationRead'> = (...args) => rpc('markNotificationRead', args);
export const dismissNotification: Fn<'dismissNotification'> = (...args) => rpc('dismissNotification', args);
export const markAllNotificationsRead: Fn<'markAllNotificationsRead'> = (...args) => rpc('markAllNotificationsRead', args);
export const listVisibleEvents: Fn<'listVisibleEvents'> = (...args) => rpc('listVisibleEvents', args);
export const createRequirementFromCalc: Fn<'createRequirementFromCalc'> = (...args) => rpc('createRequirementFromCalc', args);
export const acceptSelectionVariant: Fn<'acceptSelectionVariant'> = (...args) => rpc('acceptSelectionVariant', args);
export const updatePositionAccessories: Fn<'updatePositionAccessories'> = (...args) => rpc('updatePositionAccessories', args);
export const reopenStaleRequirement: Fn<'reopenStaleRequirement'> = (...args) => rpc('reopenStaleRequirement', args);
export const setVerificationPolicy: Fn<'setVerificationPolicy'> = (...args) => rpc('setVerificationPolicy', args);
export const reviewEquipmentPosition: Fn<'reviewEquipmentPosition'> = (...args) => rpc('reviewEquipmentPosition', args);
export const splitPartialRequestSubmission: Fn<'splitPartialRequestSubmission'> = (...args) => rpc('splitPartialRequestSubmission', args);
export const addManualEquipmentPosition: Fn<'addManualEquipmentPosition'> = (...args) => rpc('addManualEquipmentPosition', args);
export const createKpRequestFromSpec: Fn<'createKpRequestFromSpec'> = (...args) => rpc('createKpRequestFromSpec', args);
export const listOrganizations: Fn<'listOrganizations'> = (...args) => rpc('listOrganizations', args);
export const listInvites: Fn<'listInvites'> = (...args) => rpc('listInvites', args);
export const createInvite: Fn<'createInvite'> = (...args) => rpc('createInvite', args);
export const revokeInvite: Fn<'revokeInvite'> = (...args) => rpc('revokeInvite', args);
export const reissueInvite: Fn<'reissueInvite'> = (...args) => rpc('reissueInvite', args);
export const validateInviteToken: Fn<'validateInviteToken'> = (...args) => rpc('validateInviteToken', args);
export const requestNewInviteLink: Fn<'requestNewInviteLink'> = (...args) => rpc('requestNewInviteLink', args);
export const sendInviteVerificationCode: Fn<'sendInviteVerificationCode'> = (...args) => rpc('sendInviteVerificationCode', args);
export const verifyInviteEmailCode: Fn<'verifyInviteEmailCode'> = (...args) => rpc('verifyInviteEmailCode', args);
export const completeInviteRegistration: Fn<'completeInviteRegistration'> = (...args) => rpc('completeInviteRegistration', args);
export const signInWithPassword: Fn<'signInWithPassword'> = (...args) => rpc('signInWithPassword', args);
export const signOut: Fn<'signOut'> = (...args) => rpc('signOut', args);
export const requestPasswordReset: Fn<'requestPasswordReset'> = (...args) => rpc('requestPasswordReset', args);
export const confirmPasswordReset: Fn<'confirmPasswordReset'> = (...args) => rpc('confirmPasswordReset', args);
export const changePassword: Fn<'changePassword'> = (...args) => rpc('changePassword', args);
export const updateMyProfile: Fn<'updateMyProfile'> = (...args) => rpc('updateMyProfile', args);
export const listMySessions: Fn<'listMySessions'> = (...args) => rpc('listMySessions', args);
export const registerOtherDeviceSession: Fn<'registerOtherDeviceSession'> = (...args) => rpc('registerOtherDeviceSession', args);
export const revokeOtherSessions: Fn<'revokeOtherSessions'> = (...args) => rpc('revokeOtherSessions', args);
