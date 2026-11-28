import { Scope } from '@common/db'

export type PlanLimits = Record<string, number | null>

export interface PlanDefinition {
    id: string
    productIds?: string[]
    limits: PlanLimits
}

export enum PlanSource {
    SUBSCRIPTION = 'subscription',
    TRIAL = 'trial',
    DEFAULT = 'default',
}

export interface TrialConfig {
    days: number
    planId: string
}

export type ResourceCounter = (scope: Scope) => Promise<number>
