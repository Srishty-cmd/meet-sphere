const ROLES = ['admin', 'core', 'volunteer', 'participant'];

// Roles a person may pick for themselves when signing up.
const SELF_ASSIGNABLE_ROLES = ['volunteer', 'participant'];

// Core team members and admins can manage events, groups and AI plans.
const isStaff = (user) => !!user && (user.role === 'core' || user.role === 'admin');

const isAdmin = (user) => !!user && user.role === 'admin';

const canManageResource = (user, resource) =>
  isAdmin(user) || (isStaff(user) && String(resource.createdBy) === String(user._id));

module.exports = { ROLES, SELF_ASSIGNABLE_ROLES, isStaff, isAdmin, canManageResource };
