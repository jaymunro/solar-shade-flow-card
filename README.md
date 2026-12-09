# Solar Shade & Flow Card

A Home Assistant dashboard card for drawing your own energy flow diagram on a background image. A grid and a house are enough to get started. Solar panels, batteries and shadow-casting objects are optional.

[Release notes](https://github.com/jaymunro/solar-shade-flow-card/releases)

<img width="855" height="942" alt="Screenshot 2026-12-09 at 10 40 05 AM" src="https://github.com/user-attachments/assets/4a963699-c0ae-44eb-99c9-1f77148f7d76" />

<details>
<summary>Watch live power flows (6 seconds)</summary>

![Live solar, battery, house and grid power flows over an illustrated Christchurch roof.](live-flows.webp)

</details>

<details>
<summary>See the editor and shadow preview</summary>

![Card editor with the cloudiness slider, battery charge meter, minimum flow power and weather fallback](shadow-preview-v0.6.0.webp)

Set a date and move the time slider to preview shadows, or choose **Live sun** to return to the current sun position.

</details>

## Try the demo

[Open the interactive demo](https://jaymunro.github.io/solar-shade-flow-card/demo.html). It comes with a fictional roof and test readings. Switch between **Solar and battery** and **Grid and house only** to try both configurations.

## Install with Marketplace or HACS

1. In **Settings → Marketplace**, open **Custom repositories** from the menu and add `https://github.com/jaymunro/solar-shade-flow-card` as a **Dashboard** repository. On installations using HACS, open **HACS → Custom repositories** and use the same URL and category.
2. Open **Solar Shade & Flow Card** in Marketplace or HACS and download it. If you already installed it manually, remove the old `/local/solar-shade-flow-card.js` resource entry so Home Assistant loads one copy. Your saved cards use the same card type.
3. Refresh Home Assistant. Edit your dashboard and choose **Add card → Solar Shade & Flow Card**.

## Manual installation

1. Copy `solar-shade-flow-card.js` into Home Assistant's `config/www/` directory.
2. Under **Settings → Dashboards → Resources**, add `/local/solar-shade-flow-card.js` as a JavaScript module.
3. In a dashboard, choose **Add card → Solar Shade & Flow Card**.

## Set up your card

Choose an object based on what it represents on your dashboard.

| Object | When to choose it |
| --- | --- |
| Solar array | A group of panels you want to draw on the roof and link to a solar production reading. |
| Battery | A home battery with a charge or discharge power reading and an optional charge level. |
| Grid | The connection to the electricity grid. Use your grid import/export power reading. |
| House | Your whole-home power reading. The card displays the entity you choose. |
| Load | A separately measured consumer, such as an EV charger, heat pump or hot-water cylinder. Loads are displayed independently of the House reading. |
| Chimney | A masonry chimney or similar obstruction with a square footprint that casts a shadow. |
| Metal flue | A round pipe that casts a shadow. You can also set the size of its rain cap. |

Add objects, select the object where a flow should start, and press **Add flow**. Click the destination on the image or choose it from the list. Drag the object to move it and use the bend handles to route its flow. Assign existing Home Assistant entities to the readings and flows. Save through the normal dashboard editor.

See the [energy flow setup guide](docs/flow-setup.md) for a Powerwall example, sign conventions and optional estimates for unmetered paths.

Use **Upload photo** to choose a JPEG, PNG or GIF. Home Assistant stores the original in its image store, and the card saves a reference to it. **Download photo** saves the source image without the card's overlays. The standalone demo keeps the uploaded image in memory for the open demo session. An image URL such as `/local/my-roof.jpg` also works.

Under **Background scale and orientation**, set the real width shown and the direction of north. Use 0° for north at the top of the image, or 90° for north at the right. **Show north indicator on the card** adds an arrow using the same direction as the shadow model.

Uploading a photo fills in its aspect ratio. If you know a shorter distance in the photo, choose **Calibrate from two points**, click its endpoints, enter the distance in metres and apply it. The card works out the full image width and height using the image proportions. Use a top-down image for best results.

After setting the scale, the editor shows object positions and solar array dimensions in metres or feet. **Length units** follows Home Assistant by default and can be overridden for each card. Imperial mode uses feet for positions and calibration, and inches for chimney widths and small flue dimensions. Positions measure from the image edges to the object's centre. The layout stays anchored when you switch units or recalibrate.

Drag a solar badge to place it on or beside its array. Connected flow lines follow the badge and keep any manual bends. Drag the panel area to move the array and badge together. Use **Centre badge on array** to reset the badge position. Badges widen and wrap to fit longer names.

Click empty space to clear the current selection. Arrow keys move a focused object, badge or bend. Enter opens the selected object's controls.

Click or tap a flow line to select it in the editor, or focus it and press Enter. To route it along the grid, turn on **Horizontal and vertical only**. Both routing modes use rounded bends.

A flow reads its selected power sensor in W, kW or MW. Its sign sets direction and its magnitude controls pulse speed. Use **Reverse positive direction** if your sensor uses the opposite sign convention. Load and device readings are display-only.

Select a flow to change its colour and line pattern, add a glow, or turn off animation. A solid line stays continuous while a moving highlight shows direction. Badge readings use kW from 1,000 W in either direction, and W for smaller readings.

Under **Flow display**, set **Minimum flow power (W)** to control when lines light up. The default is 20 W in either direction. Below that, lines are dimmed like zero flow. Set it to 0 to highlight any nonzero flow.

On the dashboard, tap a flow line to see its current power and direction. Tap a badge to open Home Assistant's entity details and history where available. If a battery has a charge-level entity, its battery-shaped meter shows the current charge. Tap the meter to open charge-level history. The numeric percentage stays beside the power reading.

Search by Home Assistant display name or entity ID if the entity list is long. Object readings default to power. The battery charge field defaults to battery sensors and unclassified percentage readings with a battery or charge-related name. Clear the field's filter to see other sensors, numbers and input numbers. Flow choices show only entities with power units of W, kW or MW. Each picker shows up to 30 matches plus the current selection.

Add a chimney or a metal flue and enter its dimensions to preview its shadow. Live mode reads Home Assistant's `sun.sun`. The date and time controls preview another instant using the Home Assistant location and the viewing device's local time zone.

## Cloud response

Enable **Adjust tint and shadow softness** to use recent solar output as an estimate of local cloudiness. The card compares the current power from each solar array with the upper end of its Home Assistant recorder history at similar sun angles. It needs at least three prior days with comparable readings. With several arrays, the card looks for a drop across arrays so one shaded string has less influence. Choose a **Fallback weather** entity for low sun, insufficient history, or missing solar readings.

Use the **Cloudiness preview** slider above the roof to compare sunshine and overcast at the same time of day. **Live sun** resets both the time and cloud preview. The sun position still sets the shadow direction and length.

The card normally uses the entities assigned to Solar array objects. In the code editor, `cloud.solar_entities` can specify a different list of power entity IDs. For systems with export limiting, set `cloud.grid_entity` to a signed grid power sensor with negative export and `cloud.export_limit_entity` to the positive export limit in power units. The card uses the weather fallback near that cap. Other forms of curtailment can still resemble clouds in solar readings.

## Shadow model

Cards project shadows onto a flat plane until you add a roof section. In the visual editor, choose **Set up roof shape**, then **Add roof section** and click two opposite corners. For an angled roof, drag the circular arrow on the selected section to turn it.

Choose **Level**, **Single slope**, **Gable**, or **Hip**, and select a pitch for sloped roofs. Drag a section to move it or pull a corner to resize it. On a gable, choose the ridge direction and drag the white ridge handle sideways if the ridge is off-centre. New gables start with **Auto-align ridge to longer side** on. Turn it off to keep the current ridge direction fixed while resizing. Moving it keeps the ridge and eave heights fixed and changes the pitch of both faces. On a single slope, choose the high edge. The highlighted edge helps orient these choices.

Overlap two gables where they cross. The card keeps the uppermost faces and draws the join as a dashed line in the editor. Use **Exact measurements** to enter a pitch or an eave height relative to the lowest section. The card reuses the image scale and north direction.

The time and cloudiness previews also work with roof faces. Chimneys and flues use the roof height at their centres, and shadows are projected separately across each mapped face. Unmapped areas retain the flat projection. Roof sections are rectangular footprints, so approximate irregular outlines with several sections. The card uses existing entities, and configuration is saved as dashboard card data. It does not write to devices or create helpers.

## Report an issue

[Report a bug, suggest an enhancement or ask for help](https://github.com/jaymunro/solar-shade-flow-card/issues/new/choose). The [reporting guide](CONTRIBUTING.md) explains which form to use and what information helps.

## Licence

The card code is available under the [MIT licence](LICENSE).

The illustrated demo backgrounds are based on [LINZ imagery](https://data.linz.govt.nz/layer/123118-christchurch-0075m-urban-aerial-photos-2025/) from Environment Canterbury ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and shown with card overlays.
