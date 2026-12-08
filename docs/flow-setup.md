# Set up energy flows

Start with the power readings you already have in Home Assistant. A single grid-to-house line is enough for a home with only a grid meter and a whole-home power sensor. Add solar and a battery as your setup requires.

## Find the readings

Open **Developer tools → States** and look for live readings in W, kW or MW. Energy totals in kWh describe usage over time. Use live power for the flow lines, and a percentage entity for battery charge level.

Here is an example using the aggregate readings from a Tesla Powerwall gateway. The entity IDs are examples. Check the units and signs on your own system against the Tesla app or another trusted meter during known import, export, charge and discharge. [Home Assistant Tesla Powerwall integration](https://www.home-assistant.io/integrations/powerwall/)

| Object | Example entity | Example sign convention |
| --- | --- | --- |
| Solar array or solar total | `sensor.powerwall_solar_power` | Positive when generating |
| House | `sensor.powerwall_load_power` | Positive when consuming |
| Grid | `sensor.powerwall_site_power` | Positive for import, negative for export |
| Battery | `sensor.powerwall_battery_power` | Positive for discharge, negative for charge |
| Battery charge level | `sensor.powerwall_charge` | A percentage from 0 to 100 |

When a gateway reports the total for several arrays or batteries, use that reading once. Use individual readings for individual equipment if you have meters for it. A separately metered EV charger may already be part of the House total, so adding it again when calculating the total would double-count it.

## Draw a measured power bus

Add your four objects and assign their existing entities as badge readings. Add a **Load** object called **Power bus**, leave its reading entity empty, and use it as the junction where all four lines meet. For each line, choose the corresponding **Power entity**. The line has its own entity setting even when a connected badge shows the same reading.

| From | To | Select this power entity | Positive reading shows |
| --- | --- | --- | --- |
| Solar | Power bus | Solar production | Solar → Power bus |
| Grid | Power bus | Grid net power | Grid → Power bus |
| Battery | Power bus | Battery net power | Battery → Power bus |
| Power bus | House | Whole-home demand | Power bus → House |

Positive readings flow from **From** to **To**. Negative readings flow the other way. If your grid sensor is positive on export, or your battery sensor is positive while charging, enable **Reverse positive direction** on that line. The setting changes the animation direction and leaves the signed badge reading as reported.

These example readings use the signs in the table and assume all meters are sampled at the same instant.

| Situation | Solar | House | Grid | Battery | What the diagram shows |
| --- | ---: | ---: | ---: | ---: | --- |
| Daytime export | 5 kW | 2 kW | −3 kW | 0 kW | Solar supplies the bus, which feeds House and Grid. |
| Solar charging | 5 kW | 2 kW | −1 kW | −2 kW | The bus supplies House, Battery and Grid. |
| Evening discharge | 0 kW | 3 kW | +1 kW | +2 kW | Grid and Battery both supply the bus, which feeds House. |

## Estimate a path that has no meter

A net reading tells you how much crosses a meter. It can leave multiple possible source-to-destination splits. For example, with 4 kW of solar, 1 kW of grid import, 3 kW of house demand and 2 kW of battery charging, the same totals fit either of these allocations:

- Solar supplies 3 kW to the house and 1 kW to the battery. Grid supplies the other 1 kW to the battery.
- Solar supplies 2 kW to the house and 2 kW to the battery. Grid supplies the other 1 kW to the house.

If you want a separate **Solar → Battery** line, choose an explicit rule and label the reading as an estimate. The following example allocates solar to the house first and then puts the remaining solar into the battery, capped at the measured charging power. In the example above, this displays 1 kW. Apply one consistent allocation order if you estimate several paths, so the same available power is assigned only once.

Powerwall still controls charging and export. Self-Powered mode is a useful reference for a solar-first display. Time-Based Control (Savings), backup reserve, and grid charging or export settings can change when the battery charges or discharges. The formula describes the dashboard's allocation rule. [Tesla Self-Powered](https://www.tesla.com/support/energy/powerwall/mobile-app/self-powered) · [Tesla Savings mode](https://www.tesla.com/support/energy/powerwall/mobile-app/savings-mode-user-guide) · [Tesla advanced settings](https://www.tesla.com/support/energy/powerwall/mobile-app/advanced-settings)

### Optional template sensor

This example assumes all three inputs already report **watts**, solar generation and house demand are positive, and battery charging is negative. Replace the example entity IDs. For each input that reports kW, change its `| float(0) %}` to `| float(0) * 1000 %}`. If your battery reports charging as positive, change `[-battery, 0]` to `[battery, 0]`. Use comparable measurements from the same system. If meters disagree for brief periods, compare their update times and use the measured bus when the estimates are misleading.

Add the sensor to your Home Assistant YAML configuration. If you already have a `template:` key, add the sensor to that list. The availability check treats missing inputs as unavailable rather than showing a zero estimate. [Home Assistant Template integration](https://www.home-assistant.io/integrations/template/)

<!-- {% raw %} -->

```yaml
template:
  - sensor:
      - name: "Estimated solar to battery"
        device_class: power
        state_class: measurement
        unit_of_measurement: W
        availability: >
          {{ is_number(states('sensor.powerwall_solar_power'))
             and is_number(states('sensor.powerwall_load_power'))
             and is_number(states('sensor.powerwall_battery_power')) }}
        state: >
          {% set solar = states('sensor.powerwall_solar_power') | float(0) %}
          {% set house = states('sensor.powerwall_load_power') | float(0) %}
          {% set battery = states('sensor.powerwall_battery_power') | float(0) %}
          {% set surplus = [solar - house, 0] | max %}
          {% set charging = [-battery, 0] | max %}
          {{ [surplus, charging] | min }}
```

<!-- {% endraw %} -->

Check the template in **Developer tools → Template** and confirm the resulting sensor's entity ID in **States**. Assign it to a line from **Solar** to **Battery**. Since the estimate is nonnegative, leave **Reverse positive direction** off. Use a distinct line style or a clearly labeled display to distinguish estimates from meter readings.
