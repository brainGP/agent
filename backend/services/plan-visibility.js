export function hasPlanContent(plan, hasMessages = false) {
  return hasMessages || !!plan.draft?.trim() || !!plan.tasks?.length || plan.title !== 'Шинэ төлөвлөгөө';
}
