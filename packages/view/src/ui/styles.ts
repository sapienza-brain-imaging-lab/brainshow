import { createElement } from 'react'

/** The styles of the image panel, added once to the page */
const css = `
.bs-alphaFade {
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, var(--mantine-color-body), transparent);
}

.bs-plot {
  flex: 1;
  position: relative;
}

.bs-histogram {
  width: 100%;
  height: 44px;
  display: block;
  overflow: visible;
  border-bottom: 1px solid var(--mantine-color-dark-4);
}

.bs-limit {
  stroke: rgb(255 255 255 / 0.7);
  stroke-width: 1;
}

.bs-track {
  flex: 1;
  height: 16px;
  position: relative;
  border-radius: 3px;
  background: var(--mantine-color-dark-7);
  cursor: pointer;
  touch-action: none;
}

.bs-outside {
  position: absolute;
  top: 3px;
  bottom: 3px;
  pointer-events: none;
}

/* Below the minimum or the threshold, nothing is shown */
.bs-hiddenValues {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 1;
  pointer-events: none;
  border-radius: 3px 0 0 3px;
  background: #000;
}

.bs-threshold {
  position: absolute;
  top: -4px;
  bottom: 0;
  width: 12px;
  margin-left: -6px;
  cursor: ew-resize;
  outline: none;
  touch-action: none;
}

.bs-threshold::before {
  content: "";
  position: absolute;
  left: 5px;
  top: 6px;
  bottom: 0;
  width: 2px;
  background: var(--mantine-color-cyan-4);
  opacity: 0.5;
}

.bs-threshold::after {
  content: "";
  position: absolute;
  left: 1px;
  top: 0;
  border: 5px solid transparent;
  border-top: 7px solid var(--mantine-color-cyan-4);
  opacity: 0.5;
}

.bs-threshold[data-active]::before,
.bs-threshold[data-active]::after,
.bs-threshold:hover::before,
.bs-threshold:hover::after,
.bs-threshold:focus-visible::before,
.bs-threshold:focus-visible::after {
  opacity: 1;
}

.bs-outside {
  border-radius: 0 3px 3px 0;
}

.bs-segment {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 2px;
  overflow: hidden;
  cursor: grab;
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.2);
}

.bs-segment:active {
  cursor: grabbing;
}

.bs-edge {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 10px;
  margin-left: -5px;
  cursor: ew-resize;
  outline: none;
}

.bs-edge::after {
  content: "";
  position: absolute;
  left: 4px;
  top: 0;
  bottom: 0;
  width: 2px;
  border-radius: 1px;
  background: var(--mantine-color-white);
  box-shadow: 0 0 2px rgb(0 0 0 / 0.8);
}

.bs-edge:hover::after,
.bs-edge:focus-visible::after {
  background: var(--mantine-color-blue-4);
  width: 3px;
}

/* The value of the threshold, right below where it is */
.bs-thresholdValue {
  flex: 1;
  position: relative;
  height: 20px;
  margin-top: -4px;
}

.bs-thresholdValue > * {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
}

/* Opacity that grows with the values */
.bs-alphaRamp {
  flex: 1;
  height: 8px;
  border-radius: 4px;
  background: linear-gradient(
    to right,
    transparent,
    var(--mantine-color-gray-3)
  );
  box-shadow: inset 0 0 0 1px var(--mantine-color-dark-4);
}

.bs-colorChip {
  width: 18px;
  height: 10px;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.2);
}

.bs-pickerGroup {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--mantine-color-dimmed);
  margin: 0 0 4px 6px;
}

.bs-solid {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25);
}

.bs-solid[data-selected] {
  outline: 2px solid var(--mantine-color-blue-4);
  outline-offset: 2px;
}

.bs-pickerRow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px;
  border-radius: var(--mantine-radius-sm);
}

.bs-pickerRow:hover {
  background: var(--mantine-color-dark-5);
}

.bs-pickerRow[data-selected] {
  background: var(--mantine-color-blue-light);
  color: var(--mantine-color-blue-light-color);
}

.bs-pickerPreview {
  width: 96px;
  height: 12px;
  border-radius: 3px;
  flex: none;
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.15);
}
`

/** Class names, prefixed so as not to clash with those of the app */
export const classes = {
  alphaFade: 'bs-alphaFade',
  plot: 'bs-plot',
  histogram: 'bs-histogram',
  limit: 'bs-limit',
  track: 'bs-track',
  outside: 'bs-outside',
  hiddenValues: 'bs-hiddenValues',
  threshold: 'bs-threshold',
  segment: 'bs-segment',
  edge: 'bs-edge',
  thresholdValue: 'bs-thresholdValue',
  alphaRamp: 'bs-alphaRamp',
  colorChip: 'bs-colorChip',
  pickerGroup: 'bs-pickerGroup',
  solid: 'bs-solid',
  pickerRow: 'bs-pickerRow',
  pickerPreview: 'bs-pickerPreview'
}

/**
 * A component that adds some styles to the head of the page, once, however many
 * times it is used. Each class is repeated, so that these rules win over those of
 * Mantine for the same elements (such as Text and UnstyledButton), whatever their
 * order.
 */
export const createStyles = (href: string, css: string) => {
  const strongCss = css.replace(/\.(bs-\w+)/g, '.$1.$1')
  return () =>
    createElement('style', { href, precedence: 'brainshow' }, strongCss)
}

export const Styles = createStyles('brainshow-image-panel', css)
