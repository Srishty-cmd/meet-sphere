export const isStaff = (user) => user?.role === 'core' || user?.role === 'admin';

export function canManageResource(user, resource) {
  return user?.role === 'admin' || (
    isStaff(user) && String(resource.createdBy?._id ?? resource.createdBy) === String(user.id ?? user._id)
  );
}
