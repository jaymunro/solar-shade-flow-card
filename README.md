# Solar Shade & Flow Card

A Home Assistant dashboard card for drawing your own energy flow diagram on a background image. A grid and a house are enough to get started. Solar panels, batteries and shadow-casting objects are optional.

## Try the prototype

Open `demo.html` in a browser. It comes with a fictional roof and test readings. Switch between **Solar and battery** and **Grid and house only** to try both configurations.

## Install for development

1. Copy `solar-shade-flow-card.js` into Home Assistant's `config/www/` directory.
2. Under **Settings → Dashboards → Resources**, add `/local/solar-shade-flow-card.js` as a JavaScript module.
3. In a dashboard, choose **Add card → Solar Shade & Flow Card**.
4. Add objects and connect them using **Add flow**. Drag the handles to place objects and bends. Assign an existing Home Assistant entity to each reading or flow. Save through the normal dashboard editor.

For the background, enter an image URL such as `/local/my-roof.jpg`. Set the image's width-to-height ratio, the real width it covers in metres and where north is relative to the top of the image. Arrow keys move a focused handle. Enter opens the selected object's controls.

Click or tap a flow line to select it in the editor, or focus it and press Enter. To route it along the grid, turn on **Horizontal and vertical only**. Both routing modes use rounded bends.

A flow reads its selected power sensor in W, kW or MW. Its sign sets direction and its magnitude controls pulse speed. Use **Reverse positive direction** if your sensor uses the opposite sign convention. Load and device readings are display-only.

Add a chimney or a metal flue and enter its dimensions to preview its shadow. Live mode reads Home Assistant's `sun.sun`. The date and time controls preview another instant using the Home Assistant location and the viewing device's local time zone.

## Prototype scope

This version projects shadows onto a flat plane. Roof pitch and multiple roof faces, weather-dependent shadow softness, and pylons are future work. The card uses existing entities, and configuration is saved as dashboard card data. It does not write to devices or create helpers.
