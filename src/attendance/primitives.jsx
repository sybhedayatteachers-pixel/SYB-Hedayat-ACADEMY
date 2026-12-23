// Shared UI primitives for the Attendance module.
//
// The app already ships these in components/ui.jsx, so they are re-exported
// here instead of being reimplemented: the module gets one stable UI surface
// and there is still exactly one Button/Badge/Card/ModalShell in the codebase.
export {
  Badge,
  Button,
  Card,
  EmptyState,
  ModalShell,
  PageHeader,
  SortControl,
  SortableTh,
  TimeTag,
} from '../components/ui.jsx';
