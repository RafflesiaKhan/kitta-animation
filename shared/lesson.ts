/** A sample scene for two people: a Spanish teacher and her student. */
export const lessonScript = (teacher: string, student: string) => `[${teacher}] [camera: wide] [ex: happy] [ac: wave] You're doing so well today! [ac: explain] Let's try this next phrase together, nice and slow:
[${teacher}] [camera: ${teacher}] [ex: happy] [ac: explain] "El clima de hoy es absolutamente hermoso." [react: ${student}, nod @80%]
[${student}] [camera: ${student}] [ex: thinking] [ac: think] Okay, let me try... El clima de hoy es... [ex: happy] absolutamente hermoso.
[${teacher}] [camera: group] [ex: excited] [ac: celebrate] Spot on! [react: ${student}, happy] [ex: happy] [ac: explain] Your cadence on "absolutamente" was super clean.
[${teacher}] [camera: ${teacher}] [ex: happy] [ac: explain] Now let's order a coffee: "Me gustaría pedir un café cortado, por favor."
[${student}] [camera: ${student}] [ex: thinking] [ac: explain] Me gustaría pedir, un café cortado, por favor. [react: ${teacher}, nod @70%]
[${student}] [camera: group] [ex: surprised] [ac: shrug] Hey, that one [ex: happy] actually felt natural!
[${teacher}] [camera: ${teacher}] [ex: excited] [ac: explain] It sounded completely natural! [ex: wink] [ac: nod] You're ready for Madrid.
[${student}] [camera: group] [ex: happy] [ac: wave] Oh, thanks!`;
