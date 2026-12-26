import { createStyles } from '../styles'

/** The styles of the tables, added once to the page */
const css = `
.bs-tables {
  position: relative;
  height: 100%;
  background: var(--mantine-color-body);
}

.bs-table {
  position: absolute;
  inset: 0;
}

/* It keeps its size, and so the rows that it shows */
.bs-table[data-hidden] {
  visibility: hidden;
}

.bs-tabs {
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.bs-tabs [role='tablist'] {
  flex-wrap: nowrap;
}

.bs-tabs [role='tab'] {
  padding: 6px 10px;
  white-space: nowrap;
}

/* An analysis can have many maps */
.bs-menu {
  max-height: 60vh;
  overflow-y: auto;
}
`

export const classes = {
  tables: 'bs-tables',
  table: 'bs-table',
  tabs: 'bs-tabs',
  menu: 'bs-menu'
}

export const Styles = createStyles('brainshow-tables', css)
