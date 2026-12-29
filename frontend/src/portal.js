export const portalRole = process.env.REACT_APP_PORTAL_ROLE;
export const portalLabel = {
  admin: 'Admin',
  core: 'Core Member',
  volunteer: 'Volunteer',
  participant: 'Participant',
}[portalRole];
export const allowSignup = !portalRole || ['volunteer', 'participant'].includes(portalRole);
