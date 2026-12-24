import type { UserValidateEvent } from '@netlify/functions'

// Nobody but the owner can even create an account.
export default {
  userValidate(event: UserValidateEvent) {
    const owner = Netlify.env.get('OWNER_EMAIL')?.trim().toLowerCase()
    if (!owner || event.user.email?.trim().toLowerCase() !== owner) return event.deny()
  },
}
