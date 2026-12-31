export function isCapsuleOpenAt(capsule, now = new Date()) {
  if (capsule.is_draft || !capsule.date_open) return false;
  const openingTime = new Date(capsule.date_open).getTime();
  return Number.isFinite(openingTime) && now.getTime() >= openingTime;
}

export function canJoinCapsule(capsule) {
  return capsule.capsule_type === "group" && !capsule.is_draft;
}
