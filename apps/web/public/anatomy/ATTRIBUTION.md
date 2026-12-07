# Anatomical model — attribution and license

`body.glb` and `atlas-2d.json` are derived works of **BodyParts3D 3.0**,
© The Database Center for Life Science (DBCLS), Japan, licensed under
**Creative Commons Attribution-Share Alike 2.1 Japan (CC BY-SA 2.1 JP)**:
https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en

Source: https://lifesciencedb.jp/bp3d/ (data release 3.0, mirrored at
https://github.com/Kevin-Mattheus-Moerman/BodyParts3D, `assets/BodyParts3D_data/stl`).

Changes made for THE PLAN (pipeline in `tools/anatomy/`):

- selection of 324 meshes (right side and midline: muscles, main tendons and ligaments, skeleton); left-side meshes
  are not stored and are mirrored from the right side at runtime;
- vertex welding, mesh simplification (meshoptimizer), coordinate conversion to metres (Y up),
  quantization and EXT_meshopt_compression;
- `atlas-2d.json`: front and back orthographic projections of the same model, traced to SVG
  outlines (one outline per visible structure).

These two files are distributed under the same license, CC BY-SA 2.1 JP. The rest of THE PLAN
is not affected by this license. Knee ligaments, menisci and the pelvic floor are not part of
the model: THE BODY shows them as an original schematic drawing or as text, and says so.
