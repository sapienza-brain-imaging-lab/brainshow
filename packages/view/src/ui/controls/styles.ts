import { createStyles } from '../styles'

/** The styles of the controls, added once to the page */
const css = `
.bs-section {
  font-size: var(--mantine-font-size-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--mantine-color-blue-4);
}

.bs-card {
  padding: 4px 0;
}

/* Only while it moves, so that it stands out from the others */
.bs-card[data-dragging] {
  border-radius: var(--mantine-radius-md);
  background: var(--mantine-color-dark-6);
  box-shadow: var(--mantine-shadow-lg);
  position: relative;
  z-index: 1;
}

.bs-card[data-hidden] .bs-name {
  opacity: 0.5;
}

.bs-handle {
  cursor: grab;
  color: var(--mantine-color-dark-2);
  touch-action: none;
}

.bs-handle:active {
  cursor: grabbing;
}

/* The settings of an expanded image, set apart from the list */
.bs-panel {
  margin-top: 6px;
  padding: 4px 8px 8px;
  border-radius: var(--mantine-radius-md);
  background: var(--mantine-color-dark-6);
}

/* An analysis can have many maps */
.bs-menu {
  max-height: 60vh;
  overflow-y: auto;
}
`

export const classes = {
  section: 'bs-section',
  card: 'bs-card',
  name: 'bs-name',
  handle: 'bs-handle',
  panel: 'bs-panel',
  menu: 'bs-menu'
}

export const Styles = createStyles('brainshow-controls', css)
