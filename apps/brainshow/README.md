# brainshow-app

Web app that shows the maps and the atlases of [BIDS](https://bids.neuroimaging.io) datasets
on surfaces and slices. It needs [the server](../server/README.md):

```bash
pnpm turbo run build --filter brainshow-app --filter brainshow-server^...
node apps/server/src/bin.js --ui apps/brainshow/dist /path/to/dataset
```

Then open <http://localhost:3030> and choose a dataset. In a public server, only those with a
list of users are shown, after logging in.

`?dataset=<id>` shows a dataset, and adding `&image=<scan id>` shows that image, or surface,
at first: other apps, such as [bids-explorer](../bids-explorer/README.md), can open BrainShow
in this way. The page then adds the subject or the group and the spaces to its address, e.g.
`?dataset=<id>&of=group-all&space=MNI152NLin6Asym&topology=fsLR-32k`. The
space of the slices and the topology of the surfaces are chosen separately, and the
menus only have the images of a subject, or of a group, that can be shown there: also
those of the slices on the surfaces, and vice versa, if a fiducial surface links them
(see the [README of @brainshow/data](../../packages/data/README.md)). "Both in
slices and on surfaces", among the options of each overlay, turns this off. The images
of `group-all`, e.g. atlases and average anatomies, are also offered for all the subjects
and the other groups, if they are in the same space or have the same topology. Its
functional maps, e.g. contrasts, are not.

The filter in the bar at the top leaves in the menu of the overlays only the images of a project,
of a dataset, i.e. a derivative, or of a result of an analysis, such as a GLM. The other menus
still have all the anatomies, regions and atlases, and what is already shown remains. It is in the address: `&project=<name>`,
`&derivative=<folder>` and `&result=<id>`. For another subject or group, the project and the
dataset are kept.

The surfaces of `group-all` also replace those that somebody does not have: all of them, if
there is none in the space of the slices, or only some types, such as the flat one. The
maps are still those of the subject, e.g. the sulci on the flat surface, and the caption of
the view tells that the surface is "of group-all".

The sidebar has what the whole window shows. Each view shares it, but "Links", in the menu
of the view (a right click, or the button in its corner), can turn this off for the
background, the overlays, the regions, the surface type, the location, the viewpoint or
the zoom: from then on, the view has its own, which it finds again if it is linked and then
unlinked. Surfaces and slices have different zooms and viewpoints. Flat surfaces only follow
the rotation in the plane of the screen. The medial views of "Split surface panels" have
their own viewpoint, at first.

When the subject, the group or a space changes, the window remains as similar as possible:

- An overlay, or a region, is replaced by the one with the same name and from the same
  analysis, with the same colors and thresholds. A color range that was automatic is computed
  again, and so are the T values of p-values.
- Without one, it stays if it also is among the images of the new subject or space, as those
  of `group-all` can be. Those of `group-all` that were chosen for a subject always stay.
- Regions that were selected by hand stay in the same space, or with the same topology, e.g.
  to plot the signal of each subject in a cluster of the group.
- Tables, and the "Signal" panel, keep what was chosen in them.
- A message tells what is not available. It comes back with the first subject, group or space
  that has it.
- Volume and surface are replaced in the same way or, without one with the same name, by the
  first ones of the new subject or group.
- The crosshair stays on the same vertex or, if it was not on the surface, at the same
  coordinates; in a space that has neither of them, it goes to the origin.

Without `of`, nor `image`, `group-all` is shown or, if there is none, the first group or the first subject. Among the spaces, those with both processed
volumes and surfaces are preferred, then MNI and fsLR. In the other spaces, a yellow icon
tells that slices and surfaces cannot show the same point.

When the mouse is still, a tooltip has the values of the overlays and of the regions, or the
names of their labels, at that point. Those that are hidden are dimmed.

A click moves the crosshair. Dragging turns slices and flat surfaces in the plane of the
screen, and the other surfaces in 3D, or in the plane of the screen with Shift. With Alt, it
moves both slices and surfaces. The cursor tells what a drag does.

The wheel moves through the slices, and zooms surfaces. With Alt, Shift, Ctrl or Cmd, or by
pinching a trackpad, it also zooms slices.

A click with Ctrl, or Cmd on a Mac, selects the cluster at that point of the first visible
overlay, which must have a threshold, and copies its values into a region. With Alt, only the basin
of the point is selected, i.e. the part of the cluster around one of its peaks. "Peak
filters", in the options of the overlay, join the peaks that are too close to each other,
and the basins that are too small, shallow or low in volume. With Shift, the selection is
added to the region, or removed if the point was already there. The magic wand in the list
tells which region is changed: if none is active, a new one is made. A new region only shows
its black border, as its opacity is zero. These regions are lost when the page is closed,
and are not in links.

A region has the name of what was selected, with its number in the tables below and the
structure of its peak, e.g. "coherent t Cluster 12 Left precuneus", until a click on its
name changes it. It has the colors of the overlay, which are seen by raising its opacity.
"Save as a file", in its options, saves its values, which are NaN outside, as
`<name>_mask.dscalar.nii`, or `<name>_mask.nii.gz` if it only has voxels.

For the statistics of a contrast, "Clusters and peaks", in the options of the overlay, opens
a table below the views, which are then only surfaces or only slices, depending on where the
crosshair is. A click on a row goes there, turning the surfaces if it could not be seen, and
selects the cluster, or the basin of the peak, as with the magic wand; with Shift, it is
added to the region. The number of a cluster, among the peaks, does the same with the
cluster. Only the peaks that pass the "Peak filters" are listed. When the crosshair moves, the row of what is there is highlighted.
A selection in the views also moves the crosshair, and shows the table of its overlay, if it
is open, with the clusters or, after a click with Alt, the peaks. The tables of
many overlays can be open, each in its tab: the same button brings one to the front. They
can be downloaded as TSV, and are not in links.

If the server has the data of the statistical model of a map, "Signal", in the same options,
opens another tab below the views, which is the same for all the maps of the model: the
`SignalPanel` of [@brainshow/spm](../../packages/spm/README.md#brainshowspmui), with the
response to each condition and, for subjects, the time course. They are those of the last thing
that was chosen: the region, when a cluster or a basin is selected, or the crosshair, after a
click elsewhere. A menu goes back to any of the regions; of an atlas, it shows the area at the
crosshair, also after other clicks. The signal of a region is its first eigenvariate, or its
mean. For subjects,
the model is the adjusted design, with the degrees of freedom of the analysis; for groups, it
is their design. If a model has more than one, `*_desc-subjects_design.tsv` tells which
columns are of the same group. The data of subjects are not smoothed, as the panel tells at the crosshair: there,
the responses can differ from the maps, which come from smoothed data.

An atlas can give the names of the structures, in tables and regions, instead of "Cortex left", for the points
whose structure is not already in the file. It is the Destrieux atlas, if the subject or the
group has one; the menu with a tag, above the table, chooses another one, or none.

"Save thresholded map" saves what survives the thresholds in the format of the original
map, with the thresholds in its name, e.g. `coherent_t_unc001_clusterFDR05.dscalar.nii`:
p < 0.001 uncorrected, and p < 0.05 FDR for clusters. What is hidden is NaN, or zero if the
map has integers.

The options of a time series have a slider to choose the frame, and buttons to play all of
them as a movie. The range of colors is the same for all the frames, and the histogram is
that of the first one that has been loaded, also with the values below the threshold. The movie waits while the options are closed.

Windows open in the same browser share the current position and the regions, unless this is
turned off in the bar at the top. This also works between different subjects, if their
surfaces have the same topology and their regions have the same names.

"Copy a link to this view" gives an address that contains everything in the window: images
with their options and frame, layout, links, position, viewpoint and zoom. They are after the `#`, so
that the server never receives them. The link works for whoever can see the dataset on the
same server; images that are not there any more are skipped.

The same view is also kept in the history of the browser: after changing something, "back"
returns to it.

## Development

`pnpm dev`, in the root of the monorepo, starts the app on <http://localhost:4176>, with
[the server](../server/README.md): see [Development](../../README.md#development).

`src/catalog.ts` chooses the scans that can be shown together, their names, and what is shown
at first. `src/page` does not know BIDS: it is the layout of the page, with the views and what
each of them shares, the tables below them, and the links. The views and the controls are those
of [@brainshow/view](../../packages/view/README.md).
