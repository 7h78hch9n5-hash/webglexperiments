# Brief for a Blender scene that Splat Tide can loop and make wet

Paste this below your own description of the place.

---

Build the scene so that it can repeat without end, and export it as a Gaussian splat .ply (binary little-endian, metres, Y up, as before).

**The two ends must fit together**

- The street starts at one open end and finishes at another. No wall, gate or square closes either end.
- At both ends the cross-section is identical for the last 2 metres: same street width, same floor height, same kerbs, same wall positions and wall materials on the left and on the right. No props, signs or cables cross these 2 metres.
- Use the same light colour and brightness at both ends, so the join does not show.
- The street may be straight or have corners. If it turns, use right angles, and make the total turn 0 or 90 degrees. With 90 degrees, four copies make a block: check that the copies would not run into each other.
- Make it at least 40 metres long, with nothing recognisable in the first and last 5 metres.
- Capture 2 metres of street beyond each marked end, so the copies can overlap a little.
- Keep the sky or skyline more than 400 metres away.

**The floor must be tagged**

- The floor you walk on is one flat, level surface, in its own Blender collection called `FLOOR`. Everything that stands on it is in other collections.
- Capture the floor dry, matt and without puddles or reflections: the page adds the wet look itself. Fill it completely, also under crates and bins, with splats no more than 2.5 cm apart.
- Add one more vertex property at the end: `property uchar floor`. It is 1 for every splat that comes from the `FLOOR` collection and 0 for all others.

**Write this in the .ply header** (in the coordinates of the file, before `end_header`):

```
comment camera 0 1.60 0
comment forward 0 0 -1
comment floor 0
comment loop_start X Y Z  DX DY DZ
comment loop_end X Y Z  DX DY DZ
comment path X Y Z
comment path X Y Z
```

- `floor`: the height of the floor.
- `loop_start` and `loop_end`: the point on the floor in the middle of the street at each end, then the direction you walk there. At the end it is the direction in which you leave.
- `path`: the middle line of the walk from start to end, one line for every metre or so, clear of all props.

**Before you hand it over**, place a second copy of the scene so that its `loop_start` sits exactly on the first one's `loop_end`, facing the same way, and render a view through the join. It should look like one street.
