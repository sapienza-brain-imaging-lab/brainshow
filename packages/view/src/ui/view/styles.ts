import { createStyles } from '../styles'

/** The styles of the views, added once to the page */
const css = `
.bs-view {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  user-select: none;
  background: #000;
}

.bs-caption {
  position: absolute;
  left: 10px;
  bottom: 8px;
  right: 10px;
  pointer-events: none;
  color: var(--mantine-color-gray-3);
  text-shadow: 0 1px 2px #000;
}

.bs-menuButton {
  position: absolute;
  top: 8px;
  right: 8px;
  opacity: 0.7;
}

.bs-menuButton:hover {
  opacity: 1;
}
`

export const classes = {
  view: 'bs-view',
  caption: 'bs-caption',
  menuButton: 'bs-menuButton'
}

export const Styles = createStyles('brainshow-view', css)
