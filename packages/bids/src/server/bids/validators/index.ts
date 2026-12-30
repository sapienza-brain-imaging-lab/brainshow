import type { BidsType } from '../../../shared'
import derivative_json from './derivative_rules.json'
import file_level_json from './file_level_rules.json'
import session_level_json from './session_level_rules.json'
import subject_level_json from './subject_level_rules.json'
import top_level_json from './top_level_rules.json'

export type ValidationResults = {
  type: BidsType
  derivative: string
}

interface Rule {
  regexp: string
  tokens?: Record<string, string[] | undefined>
}

interface Validator {
  rules: RegExp[]
  type: BidsType
  derivative: boolean
}

function buildValidator(
  rules: Rule[],
  type: BidsType,
  derivative: boolean = false
): Validator {
  return {
    rules: rules.map(({ regexp, tokens }) => {
      if (tokens) {
        const keys = Object.keys(tokens)
        for (const key of keys) {
          const args = tokens[key]!.join('|')
          regexp = regexp.replace(key, args)
        }
      }
      return new RegExp(regexp)
    }),
    type,
    derivative
  }
}

// Top level
const top_level_rules: Record<string, Rule> = top_level_json
const datasetData = buildValidator(
  [
    top_level_rules.anat_top!,
    top_level_rules.asl_top!,
    top_level_rules.code_top!,
    top_level_rules.dwi_top!,
    top_level_rules.fmap_epi_top!,
    top_level_rules.fmap_gre_top!,
    top_level_rules.func_top!,
    top_level_rules.megre_mese_top!,
    top_level_rules.mp2rage_top!,
    top_level_rules.mpm_top!,
    top_level_rules.mtr_top!,
    top_level_rules.mts_top!,
    top_level_rules.root_top!,
    top_level_rules.VFA_top!
  ],
  'dataset'
)

// Subject level
const subject_level_rules: Record<string, Rule> = subject_level_json
const subjectData = buildValidator(
  [subject_level_rules.subject_level!],
  'subject'
)

// Session level
const session_level_rules: Record<string, Rule> = session_level_json
const sessionData = buildValidator(
  [
    session_level_rules.anat_ses!,
    session_level_rules.asl_ses!,
    session_level_rules.dwi_ses!,
    session_level_rules.func_ses!,
    session_level_rules.scans!
  ],
  'session'
)

// File level
const file_level_rules: Record<string, Rule> = file_level_json
const anatData = buildValidator(
  [
    file_level_rules.anat_cont!,
    file_level_rules.anat_defacemask!,
    file_level_rules.anat_mp2rage!,
    file_level_rules.anat_mtr!,
    file_level_rules.anat_multiecho!,
    file_level_rules.anat_multiflip!,
    file_level_rules.anat_multiinv!,
    file_level_rules.anat_nonparametric!,
    file_level_rules.anat_parametric!,
    file_level_rules.anat_vfa_mt!
  ],
  'anat'
)
const funcData = buildValidator(
  [
    file_level_rules.func!,
    file_level_rules.func_bold!,
    file_level_rules.func_events!,
    file_level_rules.func_phase_deprecated!,
    file_level_rules.func_timeseries!
  ],
  'func'
)
const dwiData = buildValidator([file_level_rules.dwi!], 'dwi')
const perfData = buildValidator([file_level_rules.asl!], 'perf')
const fmapData = buildValidator(
  [
    file_level_rules.fmap_gre!,
    file_level_rules.fmap_parametric!,
    file_level_rules.fmap_pepolar_asl!,
    file_level_rules.fmap_rf!,
    file_level_rules.fmap_TB1DAM!,
    file_level_rules.fmap_TB1EPI!,
    file_level_rules.fmap_TB1SRGE!
  ],
  'fmap'
)

// Derivatives
const derivatives_rules: Record<string, Rule> = derivative_json
const topDerivativeData = buildValidator(
  [derivatives_rules.tabletop!],
  'dataset',
  true
)
const anatDerivativeData = buildValidator(
  [derivatives_rules.anat!, derivatives_rules.group_anat!],
  'anat',
  true
)
const funcDerivativeData = buildValidator(
  [derivatives_rules.func!, derivatives_rules.group_func!],
  'func',
  true
)
const validators = [
  datasetData,
  subjectData,
  sessionData,
  anatData,
  dwiData,
  perfData,
  fmapData,
  funcData,
  topDerivativeData,
  anatDerivativeData,
  funcDerivativeData
]

export function validate(path: string): ValidationResults {
  for (const { rules, type, derivative } of validators) {
    for (const rule of rules) {
      const match = rule.exec(path)
      if (match && isSessionConsistent(rule, match, derivative))
        return {
          type,
          derivative: derivative ? match[1]! : 'raw'
        }
    }
  }
  return {
    type: 'none',
    derivative: 'none'
  }
}

/**
 * The session must be specified either both in the folder and in the file name,
 * or in neither: regular expressions cannot check this in JavaScript
 */
function isSessionConsistent(
  rule: RegExp,
  match: RegExpExecArray,
  derivative: boolean
) {
  if (!rule.source.includes('(?:(ses-')) return true
  const group = derivative ? 3 : 2
  return (match[group] === undefined) === (match[group + 1] === undefined)
}
