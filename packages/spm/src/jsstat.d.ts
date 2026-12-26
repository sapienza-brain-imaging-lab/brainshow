declare module 'jstat' {
  export const normal = {
    pdf: (_x: number, _mean: number, _std: number) => number,
    cdf: (_x: number, _mean: number, _std: number) => number,
    inv: (_x: number, _mean: number, _std: number) => number
  }
  export const studentt = {
    pdf: (_x: number, _df: number) => number,
    cdf: (_x: number, _df: number) => number,
    inv: (_x: number, _df: number) => number
  }
  export const chisquare = {
    pdf: (_x: number, _df: number) => number,
    cdf: (_x: number, _df: number) => number,
    inv: (_x: number, _df: number) => number
  }
  export const centralF = {
    pdf: (_x: number, _df1: number, _df2: number) => number,
    cdf: (_x: number, _df1: number, _df2: number) => number,
    inv: (_x: number, _df1: number, _df2: number) => number
  }
  export const poisson = {
    pdf: (_x: number, _lambda: number) => number,
    cdf: (_x: number, _lambda: number) => number
  }
}
