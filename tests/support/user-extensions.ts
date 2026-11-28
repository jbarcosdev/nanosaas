import { UserExtension } from '@modules/users'

interface DrawProps {
    drawNumber?: string
}

interface ReferralProps {
    platform?: string
    referrerCode?: string
}

export const marketingExtension: UserExtension<DrawProps, DrawProps> = {
    key: 'marketing',
    clientWritable: false,
    fromJSON: props => ({ drawNumber: props.drawNumber }),
    toJSON: value => value,
}

export const acquisitionExtension: UserExtension<ReferralProps, ReferralProps> = {
    key: 'acquisition',
    clientWritable: true,
    protectedPaths: ['referrerCode'],
    fromJSON: props => ({ platform: props.platform, referrerCode: props.referrerCode }),
    toJSON: value => value,
}
