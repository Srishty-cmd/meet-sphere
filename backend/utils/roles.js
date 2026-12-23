const ROLES = ['admin', 'core', 'volunteer', 'participant'];

// Roles a person may pick for themselves when signing up.
const SELF_ASSIGNABLE_ROLES = ['volunteer', 'participant'];

// Core team members and admins can manage events, groups and AI plans.
const isStaff = (user) => !!user && (user.role === 'core' || user.role === 'admin');

const isAdmin = (user) => !!user && user.role === 'admin';

module.exports = { ROLES, SELF_ASSIGNABLE_ROLES, isStaff, isAdmin };
