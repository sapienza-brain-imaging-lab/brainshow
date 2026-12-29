/**
 * They are different also for who is color blind: the first ones, more than the
 * others. In OKLab, their distances are at least 0.1 with any kind of dichromacy.
 */
const palette = [
  '#59dbf9',
  '#a35e16',
  '#6a73fb',
  '#f8bd2c',
  '#e86b97',
  '#cbeab3',
  '#7d5fad',
  '#b29b37'
]

/** Of a category, e.g. a condition, in plots: those after the last one are all gray */
export const getCategoryColor = (index: number) => palette[index] ?? '#8c8c8c'
