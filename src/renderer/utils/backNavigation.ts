import { FilterView } from '../../shared/types';

export interface MobileBackState {
  discardConfirmOpen: boolean;
  actionDrawerOpen: boolean;
  navDrawerOpen: boolean;
  settingsOpen: boolean;
  editingOrCreating: boolean;
  detailOpen: boolean;
  reorderMode: boolean;
  hasSearchQuery: boolean;
  filterType: FilterView['type'];
}

export type MobileBackAction =
  | 'close-discard-confirm'
  | 'close-action-drawer'
  | 'close-nav-drawer'
  | 'close-settings'
  | 'request-exit-edit'
  | 'close-detail'
  | 'exit-reorder'
  | 'clear-search'
  | 'reset-filter'
  | 'minimize-app';

/**
 * Deterministic Android hardware back-button resolution order.
 * Highest-priority overlays dismiss first; root 'all' list minimizes the app.
 */
export function resolveMobileBackAction(state: MobileBackState): MobileBackAction {
  if (state.discardConfirmOpen) return 'close-discard-confirm';
  if (state.actionDrawerOpen) return 'close-action-drawer';
  if (state.navDrawerOpen) return 'close-nav-drawer';
  if (state.settingsOpen) return 'close-settings';
  if (state.editingOrCreating) return 'request-exit-edit';
  if (state.detailOpen) return 'close-detail';
  if (state.reorderMode) return 'exit-reorder';
  if (state.hasSearchQuery) return 'clear-search';
  if (state.filterType !== 'all') return 'reset-filter';
  return 'minimize-app';
}
