export interface DomainEvent<TPayload = unknown> {
    type: string
    payload: TPayload
}

export type EventSubscriber<TPayload = any> = (event: DomainEvent<TPayload>) => Promise<void>

export interface SubscribeOptions {
    required?: boolean
}

export interface PublishResult {
    errors: unknown[]
    requiredErrors: unknown[]
}

interface Registration {
    subscriber: EventSubscriber
    required: boolean
}

export class EventBus {
    private readonly subscribers = new Map<string, Registration[]>()

    subscribe<TPayload = unknown> (type: string, subscriber: EventSubscriber<TPayload>, options: SubscribeOptions = {}): void {
        this.subscribers.set(type, [...(this.subscribers.get(type) ?? []), { subscriber, required: options.required === true }])
    }

    async publish<TPayload = unknown> (event: DomainEvent<TPayload>): Promise<PublishResult> {
        const errors: unknown[] = []
        const requiredErrors: unknown[] = []

        for (const { subscriber, required } of this.subscribers.get(event.type) ?? []) {
            try {
                await subscriber(event)
            } catch (error) {
                errors.push(error)
                if (required) requiredErrors.push(error)
            }
        }

        return { errors, requiredErrors }
    }

    clear (): void {
        this.subscribers.clear()
    }
}

export const eventBus = new EventBus()
