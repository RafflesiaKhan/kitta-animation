# Measure the visible character

Call measure_body with the complete measurement. Left and right always mean screen-left and screen-right as the
viewer sees them. Give coordinates as fractions of the original picture dimensions. The top-left is (0,0), x
increases rightward and y increases downward. Report visible as full, to-knees, to-waist or head-shoulders.

In points give {x,y} for the head's crown (head-top), the bottom of the chin (chin) and each paired joint:
shoulder-left/right at the upper-arm pivots, elbow-left/right, wrist-left/right, hip-left/right where the thighs
bend, knee-left/right and ankle-left/right at the foot pivots. Expand each pair to two keys. Include all keys and
use null for unseen joints. Head-top, chin and both shoulders are required. Follow the actual pose, including raised
arms and bent legs.

For each visible widths level report {y,left,right} in picture fractions. Sample the widest head, the shoulder
mass, chest, belly and hips, then the combined span across the thighs and calves. Keys are head, shoulders,
chest, belly, hips, thighs and calves. Exclude arms, tail and carried objects from trunk widths.
Omit a width if that height is hidden. For a full body, include at least one measured shoulder, chest, belly or hip width.

In posture give the head tilt (headTilt) and torso lean (lean) in degrees, clockwise positive.
Use normalized weightShift from -1 at screen-left through 0 at centre to +1 at screen-right.
