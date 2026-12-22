export const AGE_GROUPS = {
  auto: 'Auto', child: 'Child', teen: 'Teen', 'young-adult': 'Young adult', adult: 'Adult', 'older-adult': 'Older adult',
} as const;
export type AgeGroup = keyof typeof AGE_GROUPS;

export function isAgeGroup(value: unknown): value is AgeGroup {
  return typeof value === 'string' && Object.hasOwn(AGE_GROUPS, value);
}

const designs: Record<Exclude<AgeGroup, 'auto'>, string> = {
  child: '3 to 4 heads tall. Round cheeks, wide eyes, soft jaw, short neck, narrow shoulders and compact limbs. Lively, light stance, soft hair, smooth skin, playful clothes cut for a child.',
  teen: '5 to 5.5 heads tall. Tapering face, expressive medium-large eyes, emerging jaw, visible neck, developing shoulders and long limbs. Casual stance, individual haircut, smooth skin and relaxed contemporary clothing.',
  'young-adult': '5.5 to 6.5 heads tall. Defined cheekbones, proportionate eyes, clear jaw and long neck, developed shoulders and an adult build. Easy upright posture, styled hair, minimal skin lines and fitted everyday clothes.',
  adult: '5.5 to 6.5 heads tall. Mature facial planes, smaller eyes, defined jaw and substantial neck, settled shoulders and a fully developed build. Grounded stance, intentional hairstyle, subtle expression lines and clothes cut for the role.',
  'older-adult': '5 to 6 heads tall. Dignified face with expressive lids, smaller eyes, a softened jaw and natural neck. Vary shoulders and build, with a balanced stance and personal clothing style. Add restrained smile and eye lines. Preserve individual hair texture, fullness and colour. Avoid assuming baldness, grey hair or a stoop.',
};

/** Standing proportions guide the design even when only the upper body is in frame. */
export function ageDesign(age: AgeGroup = 'auto'): string {
  if (age === 'auto') return 'Follow the age shown in the reference or implied by the description. Keep people age-appropriate in proportions, features and clothing.';
  return `Target age group: ${AGE_GROUPS[age]}. ${designs[age]} Adapt these cues to the subject and keep its species and identity. The target age takes priority over conflicting age cues.`;
}
