/**
 * Services design – electrical and sanitary drawings generated from the architectural plans.
 *
 *   const des = MepDesign.design(drawing, opts)   // reads the plans (ArchTakeoff) and designs both services
 *   des.el  – points, circuits, boards, loads, cable sizes, checks
 *   des.sn  – fixtures, stacks, pipes, sizes, tank, septic tank, checks
 *   MepDesign.draw(drawing, des, 'el' | 'sn')     // a new drawing: plans in grey + the service on its own layers
 *   MepDesign.report(des)                         // calculation workbook (xlsx bytes)
 *   MepDesign.BASIS                               // every rule used, its source and whether it was read from the code
 *
 * Design basis: CES 161:2015 (ES-9, plumbing), CES 162:2015 (ES-10, electric work) and CES 163:2015 (ES-11, mechanical
 * ventilation). Where a code is silent or its table is an image, IEC 60364 / IPC practice is used and marked "practice".
 * The result is a draft for a licensed engineer to check.
 */
(function (global) {
    'use strict';
    const req = n => (typeof require !== 'undefined' ? require(n) : null);
    const Arch = () => global.ArchTakeoff || req('./arch-takeoff.js');
    const Core = () => global.CadCore || req('./cad-core.js');

    // ══ Design basis ══════════════════════════════════════════════════════
    // status: 'code' = value read from the code text · 'practice' = general practice of the named standard,
    //         not checked against the code text · 'assumed' = designer's choice, change it in the settings
    const BASIS = [
        ['el', 'Design code', 'CES 162:2015 (ES-10) Electric work – compulsory Ethiopian Standard since May 2018 – governs. Where ES-10 is silent (bathroom zones, 30 mA RCDs, socket numbers, mounting heights) IEC 60364 is followed as good practice and marked so', 'ES-10 Foreword, cl. 1.1, 2.3.3', 'code'],
        ['el', 'Lighting level', 'Any room for permanent occupation at least 100 lx (bedroom 100, living / dining 150, kitchen 300, bathroom 150, toilet / corridor / stair / store 100); office 500, drawing office 750, shop / classroom 300 lx', 'ES-10 cl. 3.4.1, 3.6.3–3.6.5, Tables 3.5, 3.7 (dwelling rooms: practice above the 100 lx floor)', 'code'],
        ['el', 'Number of light points', 'N = E × A ÷ (lamp lumens × UF 0.5 × MF 0.8), rounded, at least one per room. The mean illuminance must not fall below 0.8 × the rated value in service', 'ES-10 cl. 3.3, 3.4.1(4); lumen method', 'code'],
        ['el', 'Bathrooms', 'Switch outside the door (or a pull cord), out of reach from the bath or shower; no socket inside; 30 mA RCD on every circuit of the room (beyond ES-10: IEC 60364-7-701)', 'ES-10 cl. 15.3.2.5(3); IEC 60364-7-701 practice', 'code'],
        ['el', 'Switches', 'Every fixed light on its own readily accessible switch; two-way switching at the head and foot of every stair; switches at the latch side of the door, 1.3 m (height: practice)', 'ES-10 cl. 15.3.2.5(1), (2), (6)', 'code'],
        ['el', 'Light points and switches in dwellings', 'Ceiling points in every room, the kitchen included (battens only in offices, shops, garages). Wall bracket lights beside them: one in a bedroom (two above 14 m²), two in a living room (four from 20 m²), one in a dining room of 12 m² or more, one at the mirror of each bathroom or toilet, one on each stair, a second on a balcony above 6 m². Outside the lowest floor: one beside each outside door and about one every 12 m of outside wall. Two-way switching for stairs, bedrooms (door and bedside) and corridors of 6 m² or more. A TV outlet and a telephone / data outlet in the living room and in each bedroom', 'Practice of local design offices, counted on four issued residential sets; ES-10 gives no numbers', 'practice'],
        ['el', 'Socket outlets', 'Bedroom 3, living 4 (+1 per 10 m² above 20 m²), dining 2, kitchen 4 + cooker point, corridor 1, store 1, office 1 per 5 m²; at least 2 TV outlets per apartment. ES-10 fixes no number', 'ES-10 Section 24 (TV); practice', 'practice'],
        ['el', 'Overload protection', 'Breaker not above the cable ampacity (next standard size by Table 9.1); continuous loads at most 80 % of the circuit rating; socket circuits not above the socket rating', 'ES-10 cl. 9.4.1, Table 9.1, cl. 6.4.3, 9.9(1)', 'code'],
        ['el', 'Smallest conductors', 'ES-10 allows 1.0 mm² Cu; the design uses 1.5 mm² on 10 A lighting and 2.5 mm² on 16 A socket circuits. Neutral full size on discharge-lighting circuits', 'ES-10 cl. 4.4.1, 4.4.2(3)', 'code'],
        ['el', 'Points per circuit', 'At most 12 outlets on a two-wire circuit, each counted as at least 1 A; the design keeps 10 light points or 8 sockets per circuit', 'ES-10 cl. 8.8.1', 'code'],
        ['el', 'Residual current protection', '30 mA RCD on socket circuits, on dwelling lighting and on bathroom circuits. ES-10 asks for earth-leakage protection "if necessary" only: this is IEC good practice', 'ES-10 cl. 5.5.2.1(c), 9.4.2; IEC 60364-4-41 cl. 411.3.3', 'practice'],
        ['el', 'Dedicated circuits', 'Every appliance above 1500 W on its own circuit with an indicating switch: cooker, Injera Mitad, each water heater', 'ES-10 cl. 11.4.3, 11.5', 'code'],
        ['el', 'Assumed loads', 'Light point 100 W, socket outlet 230 VA (1 A), cooker branch 8 kW (stove up to 12 kW), Injera Mitad 3.5 kW, water heater 2 kW at 100 %', 'ES-10 cl. 8.8.1(2), 6.5.1, 6.5.7', 'code'],
        ['el', 'Maximum demand', 'Dwellings by floor area: 2500 W for the first 70 m² + 1000 W per further 70 m² (apartments: 2500 W first 45 m², 1500 W next 45 m², 1000 W per further 90 m²) + Injera Mitad 3500 W + stove 6000 W + water heaters 100 %; several dwellings 100 / 65 / 40 / 25 / 10 %. The larger of this and the circuit diversity (lighting 66 %, sockets 100 % + 40 %, cooker 10 A + 30 %) is used', 'ES-10 cl. 6.5.1, 6.5.2, Table 6.1', 'code'],
        ['el', 'Cable rating', 'PVC copper in conduit (reference method 3, two loaded conductors, 30 °C): 1.5 mm² 17.5 A · 2.5 – 24 · 4 – 32 · 6 – 41 · 10 – 57 · 16 – 76 · 25 – 101 · 35 – 125 · 50 – 151 · 70 – 192 · 95 – 232 · 120 – 269 A; grouping 2 → 0.80, 3 → 0.70', 'ES-10 Annex B Table B.1, Annex A Table A.1', 'code'],
        ['el', 'Voltage drop', 'At most 4 % from the supply terminals to any fixed equipment at full load: 1.5 % in the feeders and 2.5 % in the final circuits', 'ES-10 cl. 4.5.4, 6.4.2', 'code'],
        ['el', 'Short-circuit rating', 'Breaking capacity not below the prospective fault current (6 kA in final boards, 10 kA at the intake; from the transformer kVA otherwise); discrimination between the main and final breakers is required', 'ES-10 cl. 9.3.2, 5.5.2.7, 5.5.2.8', 'code'],
        ['el', 'Board positions', 'Readily accessible, inside the building, in the circulation space by the main entrance; floor boards above it at the rising main; never in a bathroom, closet or stairway, nor where headroom is under 2.0 m; each way labelled with the area served and the breaker rating; 1.6 m to centre (practice)', 'ES-10 cl. 5.5.1.5, 2.2.5, 2.4.1', 'code'],
        ['el', 'Wiring routes', 'All runs and the exact positions of every switch and outlet are shown on the plans; conduit square to the walls, a box at every outlet, switch and junction', 'ES-10 cl. 2.3.2(2), 8.8.2', 'code'],
        ['el', 'Supply', '230 / 380 V, 50 Hz. Three-phase when the demand is above 40 A or a three-phase motor is fed; own transformer above 150 kVA with capacitors to 0.95 power factor. Sequence: service fuse and neutral link, kWh meter, consumer switch, main breaker, distribution board', 'ES-10 cl. 6.4.1, 5.5.2.5 Fig 5.1; thresholds are utility practice', 'code'],
        ['el', 'Large supplies', 'Breakers to 2500 A (MCB to 125 A, MCCB to 630 A, air circuit breaker above); one cable to 300 mm², then parallel 240 mm² cables of the same size, length and route', 'ES-10 cl. 4.5.2, Table 9.1', 'practice'],
        ['el', 'Motors (lift, pump)', 'Conductors for 125 % of the full-load current (kW at 0.85 power factor and 0.85 efficiency); overload, undervoltage and isolator. Lift demand factors 1 lift 1.00, 2 0.95, 3 0.90, 4 0.85. One 8-person lift (7.5 kW, 11 kW above eight storeys) from five storeys', 'ES-10 cl. 11.7.1.4, Table 6.2; lift rating assumed', 'code'],
        ['el', 'Earth electrode', 'Driven rods at least Ø16 mm steel or Ø12.7 mm copper-clad, 3.0 m long, at least 3.0 m apart, interbonded with 16 mm² Cu: R = ρ ÷ (2πL) × (ln(8L/d) − 1), rods added to 10 Ω (ES-10 sets 10 Ω for the lightning earth; the same target is used for the power earth); soil 100 Ω·m assumed', 'ES-10 cl. 7.8.3.2, 7.8.3.5, 7.8.3.6, 7.18.2', 'code'],
        ['el', 'Earthing conductors', 'Earthing conductor by the largest service conductor: up to 16 mm² → 6 mm² (at least 10 mm² Cu for the system earth), 25–50 → 16, 70–150 → 50, 185 and above → 70 mm²; main bonding 2.5 / 6 / 16 / 50 mm²; water and gas services bonded at entry with at least 2.5 mm²', 'ES-10 Table 7.1, cl. 7.9.4(3), 7.5.4', 'code'],
        ['el', 'Lightning protection', 'Need from the yearly strikes Nd = Ng × collection area × 0.5 against 0.001 (IEC 62305-2 practice: ES-10 has no risk method). Layout to ES-10 (BS 6651): air terminations on ridges and roof perimeter, flat-roof mesh at most 10 × 20 m, one down conductor per 20 m of perimeter (at least 2), a test joint on each, combined earth at most 10 Ω; tape 20 × 2.5 mm Cu or Ø8 rod', 'ES-10 cl. 7.16–7.18, Tables 7.3–7.5; IEC 62305-2 for the need', 'code'],
        ['el', 'Conductor colours', 'Fixed wiring: phases red / yellow / blue, neutral black, protective conductor green-and-yellow; flexible cords brown / blue / green-and-yellow', 'ES-10 cl. 4.7, Tables 4.1, 4.2', 'code'],
        ['el', 'Symbols', 'Graphical symbols of ES-10 Section 26 (DIN 40717 / IEC 60617-11 family); filled symbols mean flush installation, open symbols surface mounting. The table is an image in the copy read: the shapes drawn are the DIN / IEC forms', 'ES-10 cl. 2.2.1(A), Table 26.1', 'practice'],
        ['el', 'Escape lighting', 'Where escape lighting is needed (hotels, assembly, offices): at least 1 lx on the escape route, on within 15 s, 30 min battery; exit signs on their own circuit. Not designed by this tool', 'ES-10 cl. 3.5.1, 20.4.1, 20.6', 'code'],
        ['sn', 'Design code', 'CES 161:2015 (ES-9) Plumbing services of buildings, compulsory since May 2018, for water supply and drainage; CES 163:2015 (ES-11) for mechanical ventilation', 'ES-9 Foreword; ES-11 Foreword', 'code'],
        ['sn', 'Water demand', '120 litres per person per day (house connection, medium standard: 120 – 200); offices 35, day schools 25 l per head', 'ES-9:2015 Table 4-4, Table 4-5', 'code'],
        ['sn', 'Water storage', 'Elevated tank only: 50 % of one day (33 – 50 %); underground only 50 – 150 %; combined 67 % underground + 33 % on the roof. A ground reservoir and pump are taken from three storeys (practice: ES-9 asks for them when the mains pressure is not enough all day)', 'ES-9:2015 cl. 4.4.5(1), 4.8.4', 'code'],
        ['sn', 'Transfer pump', 'Fills the roof tank in one hour; head = building height + 3 m, plus 20 % friction and 5 m at the outlet; 50 % efficiency; duty and standby with level switches and dry-run protection', 'ES-9:2015 cl. 4.6, 4.8.4.2 (sizing: practice)', 'practice'],
        ['sn', 'Soak-away', 'Trench floor area = persons × percolation value (s/mm) × 0.25 m² (0.2 after secondary treatment); trenches 0.3 – 0.9 m wide, 2 m apart, pipes no steeper than 1:200 on 150 mm gravel, at least 0.5 m deep; unsuitable above 140 s/mm, underdrains from 100 s/mm; water table at least 1 m below. Percolation value 20 s/mm assumed until tested', 'ES-9:2015 cl. 6.8.4, Eq. 6.2, 6.3, Annex F', 'code'],
        ['sn', 'Water pipe sizing', 'Water supply fixture units: WC 2.2, basin 0.7, shower 1.4, bath 1.4, kitchen sink 1.4, bidet 1.0, urinal 2.0; flow from the Hunter curve; velocity at most 2 m/s. ES-9 sizes with BS 6700 loading units (WC 2, basin 1.5, shower 3, bath 10, sink 3) and its Fig. 4-4 curve, which is an image in the copy read', 'IPC Appendix E (practice); ES-9:2015 cl. 4.8.3, Table 4-8', 'practice'],
        ['sn', 'Residual pressure', 'At least 0.5 kg/cm² (5 m head) at every outlet, else a tank and pump', 'ES-9:2015 cl. 4.11, 4.8.5.1', 'code'],
        ['sn', 'Service pipe', 'Not less than 20 mm', 'ES-9:2015 cl. 4.10', 'code'],
        ['sn', 'Hot water', 'Storage heater 80 – 100 l for a room with a bath, 50 – 80 l with a shower, 10 – 30 l for one or two draw-offs; stored at 60 °C; expansion 4 % of the heated volume', 'ES-9:2015 cl. 4.9.2, 4.9.7', 'code'],
        ['sn', 'Drainage fixture units', 'WC 3 (4 in public and non-residential buildings), basin 1, shower 2, bath 2, kitchen sink 2, bidet 1, urinal 4, floor drain 2', 'ES-9:2015 Table 5-24', 'code'],
        ['sn', 'Waste outlet sizes', 'WC 100 mm, basin 32, bath / shower / sink 40, floor trap 65 mm (drawn as PVC Ø110, Ø40, Ø50, Ø75); branches up to 65 mm at least 1:48; vertical waste pipes at least 75 mm', 'ES-9:2015 Table 5-32, Table 5-15, cl. 5.8.3.3', 'code'],
        ['sn', 'Branch and stack capacity', 'Units on a horizontal branch / a stack of up to 3 storeys / a taller stack in total / per storey: 50 mm 6 / 10 / 24 / 6 · 75 mm 20 / 30 / 60 / 16 · 100 mm 160 / 240 / 500 / 90 · 150 mm 620 / 960 / 1900 / 350', 'ES-9:2015 Table 5-29', 'code'],
        ['sn', 'Soil stack', 'At least 100 mm; a single stack serves up to five floors and two WCs per floor, otherwise a separate vent stack; relief vent every 10 storeys; ground-floor fixtures of tall buildings straight to the manhole', 'ES-9:2015 cl. 5.8.2.2(3), 5.8.2.2.1, 5.8.3.2, 5.5.14', 'code'],
        ['sn', 'Vent pipes', 'Main vent at least 50 mm; branch vent two-thirds of the waste pipe, at least 32 mm; terminal 1.5 m above the eaves, flat roof or parapet and above any window within 3 m', 'ES-9:2015 cl. 5.8.3.4, 5.5.16', 'code'],
        ['sn', 'Floor drains', 'One in every toilet and bathroom', 'ES-9:2015 cl. 5.8.3.6.2', 'code'],
        ['sn', 'Fixture layout', 'Fixtures side by side along the walls, clear of the door swing: shower or bath in the far corner, then the WC, the basin nearest the door. WC centre 381 mm from a side wall, 762 mm between fixture centres, 533 mm clear in front; WC compartment at least 762 × 1524 mm', 'ES-9:2015 cl. 5.3.5.3, Fig. 5-1', 'code'],
        ['sn', 'Stack position', 'In a corner beside the WC or in a pipe shaft (at least 1 m², access at ground level), in the same place on every floor; never cast in concrete, in a column, at a door or under a fixture', 'ES-9:2015 cl. 5.8.1(3), 5.8.3.2(1)', 'code'],
        ['sn', 'Pipe routes', 'Pipes run straight and square to the walls, round columns and door openings, never over switchgear; the drain leaves the building by the nearest outside wall', 'ES-9:2015 cl. 5.8.2.1, 5.8.3.1(2)', 'code'],
        ['sn', 'Drain gradient', '100 mm at 1 in 57 or steeper, 150 mm at 1 in 100 (0.75 m/s self-cleansing); at most 2.4 m/s', 'ES-9:2015 Table 5-31', 'code'],
        ['sn', 'Building drain capacity', 'Units on the building drain at 1 in 100 / 1 in 50: 100 mm 180 / 216; 150 mm 700 / 840', 'ES-9:2015 Table 5-30', 'code'],
        ['sn', 'Manholes', 'At the head of a run, at every change of direction, gradient or size and every 30 m; 600 × 600 mm to 1.0 m deep, 1000 × 750 to 1.75 m; drop pipe where the incoming invert is 1 m or more above', 'ES-9:2015 cl. 6.7.1, Table 6-2', 'code'],
        ['sn', 'Septic tank', 'V = detention 1 day × persons × daily water use (full demand) + sludge 0.15 l per person per day × 365 days; depth at least 1.2 m; first chamber two-thirds, length at least twice the width', 'ES-9:2015 cl. 6.8.2, Eq. 6.1', 'code'],
        ['sn', 'Rain water', 'One Ø110 down pipe for every 100 m² of roof (100 mm/h storm); down pipes at least Ø60. ES-9 sizes from Q = C·I·A with the Ethiopian rainfall curves of Fig. 7-3 (images in the copy read): check the intensity for the region', 'ES-9:2015 cl. 7.4, 7.5; IPC Table 1106.2 practice', 'practice'],
        ['vent', 'When needed', 'A room with no window to outside air and no air-conditioning gets mechanical ventilation; a windowless toilet or bathroom always gets an exhaust fan straight to outside', 'ES-11 cl. 2.1.1; ES-9 cl. 3.3.1', 'code'],
        ['vent', 'Air change rates', 'Toilets and bathrooms 10 per hour; commercial kitchens 20 – 60, domestic kitchens taken at 10; restaurants 10; classrooms 8; offices, shops, car parks 6; corridors, lobbies, stairs 4. Room volume on a ceiling height of at most 2.5 m', 'ES-11 Table 2.1, cl. 2.1.2', 'code'],
        ['vent', 'Toilet exhaust', 'Exhaust straight to outdoors; make-up air through a door louvre or undercut; the room kept at negative pressure; exhaust ducts with back-draught dampers', 'ES-11 cl. 2.4, 5.2.3(6)', 'code'],
        ['vent', 'Kitchen hood', 'Hood over appliances above 8 kW: Q = 1.4 × V × 2(L + W) × H × F with V at least 0.3 m/s; edge at most 1.2 m above the hob, 150 mm overhang; duct at least 9 m/s, discharge 5 m from any air intake', 'ES-11 cl. 2.3', 'code'],
        ['vent', 'Intakes and exhausts', 'Fresh-air intakes at least 5 m from any exhaust outlet; intakes near car parks at least 2.1 m above ground; bird screen of at most 10 mm mesh', 'ES-11 cl. 5.2.2, 5.2.3', 'code'],
        ['vent', 'Ducts', 'Low-pressure ducts at most 10 m/s; friction 1 Pa/m; fan power at most 0.47 W per m³/h', 'ES-11 Table 5.2, Annex III', 'code'],
        ['vent', 'Car parks', 'Basement car parks: supply and exhaust at 6 air changes (10 for smoke purge), half the exhaust at low level; above ground no fans where openings are at least 15 % of the floor', 'ES-11 cl. 2.2', 'code']
    ].map(([trade, topic, rule, src, status]) => ({ trade, topic, rule, src, status }));

    const DEF = {
        lampLm: 2000, lampW: 20, battenLm: 4000, battenW: 36, UF: 0.5, MF: 0.8,
        lightW: 100, socketVA: 230, cookerW: 8000, heaterW: 2000, mitadW: 3500, vdFinal: 2.5, vdFeeder: 1.5, ventACH: 10, ventH: 2.5,
        maxLights: 10, maxSockets: 8, threePhaseA: 40, storey: 3, feederExtra: 10,
        soilRho: 100, earthTarget: 10, Ng: 8, liftFrom: 5, transformerFrom: 150, percolation: 20, groundTank: 'auto',
        perCapita: 120, tankShare: 0.5, occupants: 0, vmax: 2.0, roofPerDP: 100,
        over: {}
    };

    // ── room kinds ───────────────────────────────────────────────────────
    const KIND = {
        bed: { n: 'Bedroom', lux: 100, sock: 3 }, living: { n: 'Living room', lux: 150, sock: 4, tv: 1, data: 1 }, dining: { n: 'Dining', lux: 150, sock: 2 },
        kitchen: { n: 'Kitchen', lux: 300, sock: 4, batten: 1, cooker: 1, sink: 1 }, bath: { n: 'Bathroom', lux: 150, sock: 0, wet: 1, heater: 1 }, toilet: { n: 'Toilet', lux: 100, sock: 0, wet: 1 },
        laundry: { n: 'Laundry', lux: 200, sock: 2, batten: 1, wet: 1 }, corridor: { n: 'Corridor / hall', lux: 100, sock: 1 }, stair: { n: 'Stair', lux: 100, sock: 0 },
        store: { n: 'Store', lux: 100, sock: 1, batten: 1 }, office: { n: 'Office', lux: 500, sock: 2, batten: 1, data: 1 }, shop: { n: 'Shop', lux: 300, sock: 2, batten: 1 },
        classroom: { n: 'Classroom', lux: 300, sock: 2, batten: 1 }, garage: { n: 'Garage', lux: 75, sock: 1, batten: 1 }, balcony: { n: 'Balcony / terrace', lux: 50, sock: 0, wall: 1 },
        room: { n: 'Room', lux: 100, sock: 2 }
    };
    function roomKind(name, type) {
        const s = String(name || '').toLowerCase();
        if (/toilet|\bw\.?\s*c\b|urinal|lavat/.test(s) && !/bath|shower/.test(s)) return 'toilet';
        if (/bath|shower|ablution/.test(s)) return 'bath';
        if (/laundry|wash\s*r/.test(s)) return 'laundry';
        if (/kitchen|kitch|pantry/.test(s)) return 'kitchen';
        if (/bed|sleep|guest r|maid|mad'?s|servant|dorm/.test(s)) return 'bed';
        if (/living|lounge|sitting|family|salon|tv r/.test(s)) return 'living';
        if (/din+ing/.test(s)) return 'dining';
        if (/stair|lift|elevator/.test(s)) return 'stair';
        if (/corridor|passage|lobby|hall\b|foyer|entrance|reception|circulation|waiting/.test(s)) return 'corridor';
        if (/store|storage|depot|closet|wardrobe/.test(s)) return 'store';
        if (/office|manager|secretary|meeting|conference|study|library/.test(s)) return 'office';
        if (/shop|boutique|show ?room|market|restaurant|cafe|bar\b/.test(s)) return 'shop';
        if (/class|lecture|lab\b/.test(s)) return 'classroom';
        if (/garage|parking/.test(s)) return 'garage';
        if (/balcon|terrace|veranda|porch|deck/.test(s)) return 'balcony';
        return type === 'wet' ? 'bath' : type === 'kitchen' ? 'kitchen' : type === 'circ' ? 'corridor' : type === 'stair' ? 'stair' : type === 'ext' ? 'balcony' : type === 'park' ? 'garage' : 'room';
    }

    // ── geometry ─────────────────────────────────────────────────────────
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; }
    function bboxOf(poly) { let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity; for (const p of poly) { if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; } return { minX, minY, maxX, maxY }; }
    function centroid(poly) { let a = 0, x = 0, y = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const f = poly[j].x * poly[i].y - poly[i].x * poly[j].y; a += f; x += (poly[j].x + poly[i].x) * f; y += (poly[j].y + poly[i].y) * f; } return Math.abs(a) < 1e-9 ? poly[0] : { x: x / (3 * a), y: y / (3 * a) }; }
    /** Edges with the unit direction and the unit normal pointing into the room. */
    function edgesOf(poly) {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length], len = dist(a, b); if (len < 1e-6) continue;
            const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len; let nx = -uy, ny = ux;
            const m = { x: (a.x + b.x) / 2 + nx * len * 0.02, y: (a.y + b.y) / 2 + ny * len * 0.02 };
            if (!inPoly(m, poly)) { nx = -nx; ny = -ny; }
            out.push({ a, b, len, ux, uy, nx, ny });
        }
        return out;
    }
    /** Point at distance s along the outline, set `inset` into the room. */
    function onPerimeter(E, s, inset) {
        const per = E.reduce((t, e) => t + e.len, 0); s = ((s % per) + per) % per;
        for (const e of E) { if (s <= e.len) return { x: e.a.x + e.ux * s + e.nx * inset, y: e.a.y + e.uy * s + e.ny * inset, e, rot: Math.atan2(e.ny, e.nx) * 180 / Math.PI - 90 }; s -= e.len; }
        const e = E[0]; return { x: e.a.x + e.nx * inset, y: e.a.y + e.ny * inset, e, rot: 0 };
    }
    function nearestOrder(start, pts) { const left = pts.slice(), out = []; let cur = start; while (left.length) { let bi = 0, bd = Infinity; left.forEach((p, i) => { const dd = dist(cur, p); if (dd < bd) { bd = dd; bi = i; } }); cur = left.splice(bi, 1)[0]; out.push(cur); } return out; }
    const pathLen = pts => pts.reduce((t, p, i) => i ? t + dist(pts[i - 1], p) : 0, 0);
    const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

    // ── 1. rooms from the architectural plans ─────────────────────────────
    function readPlans(d, o) {
        const arch = global.BuildingModel ? global.BuildingModel.arch(d) : Arch().analyse(d, {});      // one reading of the plans for every discipline
        const plans = arch.plans.filter(p => p.on !== false && p.rooms.length);
        if (!plans.length) throw new Error('No floor plans with rooms were found. The plans need closed walls, door swings and a title such as GROUND FLOOR PLAN under each plan.');
        const k = arch.units.k, U = 1 / k;
        const floors = plans.map((p, pi) => {
            const rooms = p.rooms.filter(r => r.area > 0 && (r.poly || r.at)).flatMap((r, ri) => {
                // a room whose walls do not close has no outline: a square of its area around the room name stands in
                let open = false; if (!r.poly || r.poly.length < 3) { const h = Math.sqrt(r.area) / 2 * U; r = Object.assign({}, r, { poly: [{ x: r.at.x - h, y: r.at.y - h }, { x: r.at.x + h, y: r.at.y - h }, { x: r.at.x + h, y: r.at.y + h }, { x: r.at.x - h, y: r.at.y + h }] }); open = true; }
                const ov = (o.over || {})[pi + ':' + ri] || {};
                const kind = ov.kind || roomKind(r.name, r.type), K = KIND[kind];
                const one = { id: pi + ':' + ri, name: /^unlabelled/i.test(r.name) ? K.n : r.name, kind, K, area: r.area, poly: r.poly, at: r.at, doors: r.doors || [], windows: r.windows || [], E: edgesOf(r.poly), ov, bb: bboxOf(r.poly), open };
                // Two room names inside one outline, a dry room and a wet one (BED ROOM with its SHOWER not walled off on the plan):
                // the room is the dry one, and each wet name gets a corner of it as its own small room, so that the bedroom has
                // its sockets and the shower its fixtures and drain.
                const parts = String(r.name).split(/\s*\+\s*/).filter(Boolean);
                if (!ov.kind && !open && parts.length > 1 && r.area >= 8) {
                    const kinds = parts.map(q => roomKind(q, '')), dry = kinds.findIndex(k2 => !KIND[k2].wet && k2 !== 'room'), wet = kinds.map((k2, i) => (KIND[k2].wet ? i : -1)).filter(i => i >= 0);
                    if (dry >= 0 && wet.length) {
                        const bb = one.bb, d0 = one.doors.find(dd => dd.mid), from = d0 ? d0.mid : one.at, out = [];
                        const corners = [[bb.minX, bb.minY, 1, 1], [bb.maxX, bb.minY, -1, 1], [bb.maxX, bb.maxY, -1, -1], [bb.minX, bb.maxY, 1, -1]].sort((a, b) => Math.hypot(b[0] - from.x, b[1] - from.y) - Math.hypot(a[0] - from.x, a[1] - from.y));
                        const aw = Math.min(4, Math.max(2.5, 0.18 * r.area)), side = Math.sqrt(aw) * U;
                        wet.slice(0, 2).forEach((wi, j) => {
                            const c = corners[j], x0 = c[0], y0 = c[1], x1 = c[0] + c[2] * side, y1 = c[1] + c[3] * side;
                            const poly = [{ x: Math.min(x0, x1), y: Math.min(y0, y1) }, { x: Math.max(x0, x1), y: Math.min(y0, y1) }, { x: Math.max(x0, x1), y: Math.max(y0, y1) }, { x: Math.min(x0, x1), y: Math.max(y0, y1) }];
                            out.push({ id: pi + ':' + ri + 'w' + j, name: parts[wi], kind: kinds[wi], K: KIND[kinds[wi]], area: aw, poly, at: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, doors: [], windows: [], E: edgesOf(poly), ov: {}, bb: bboxOf(poly), open: true });
                        });
                        const dk = kinds[dry];
                        return [Object.assign(one, { name: parts.filter((q, i) => !wet.includes(i)).join(' + '), kind: dk, K: KIND[dk], area: r.area - aw * out.length })].concat(out);
                    }
                }
                return [one];
            }).filter(r => r.area >= 1.0 && !r.ov.skip);
            return { title: p.title, floors: Math.max(1, p.floors || 1), box: p.box, titleSrc: p.titleSrc, rooms, pi };
        });
        return { arch, k, U, floors };
    }


    // ── columns, door openings, outside walls ─────────────────────────────
    function segSeg(a, b, c, d) { const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x), d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); }
    function segBox(a, b, bx) { if (Math.max(a.x, b.x) < bx.minX || Math.min(a.x, b.x) > bx.maxX || Math.max(a.y, b.y) < bx.minY || Math.min(a.y, b.y) > bx.maxY) return false; const inB = p => p.x >= bx.minX && p.x <= bx.maxX && p.y >= bx.minY && p.y <= bx.maxY; if (inB(a) || inB(b)) return true; const c = [{ x: bx.minX, y: bx.minY }, { x: bx.maxX, y: bx.minY }, { x: bx.maxX, y: bx.maxY }, { x: bx.minX, y: bx.maxY }]; for (let i = 0; i < 4; i++) if (segSeg(a, b, c[i], c[(i + 1) % 4])) return true; return false; }
    function ptSeg(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy; let t = L2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }
    /** Columns of every plan: small closed outlines on wall / structure layers and small solid hatches. */
    function findColumns(d, des) {
        const A = Arch(), U = des.U, out = [], ok = bb => { const w = (bb.maxX - bb.minX) / U, h = (bb.maxY - bb.minY) / U; return w >= 0.15 && h >= 0.15 && w <= 1.2 && h <= 1.2 && Math.max(w, h) / Math.min(w, h) <= 4; };
        for (const e of d.entities || []) {
            if ((e.space && e.space !== 'model')) continue;
            if (e.type === 'LWPOLYLINE' && e.isClosed && e.points && e.points.length >= 4 && e.points.length <= 8) { const role = A.layerRole(e.layer); if (role !== 'wall' && role !== 'struct') continue; const bb = bboxOf(e.points); if (ok(bb)) out.push(bb); }
            else if (e.type === 'HATCH' && (e.solid || /SOLID/i.test(e.pattern || ''))) { const pts = (e.boundary || e.points || (e.loops && e.loops[0] && (e.loops[0].points || e.loops[0])) || []); if (pts.length >= 3 && pts[0] && pts[0].x !== undefined) { const bb = bboxOf(pts); if (ok(bb)) out.push(bb); } }
        }
        try {
            const g = A.flatten(d);
            for (const h of g.hatches || []) if (h.box && ok(h.box) && (h.solid || /^(wall|struct)$/.test(A.layerRole(h.layer)))) out.push(h.box);
        } catch (e) { /* the outlines found above are enough */ }
        for (const pl of des.arch.plans || []) for (const w of pl.walls || []) if (w.rc && w.a && w.b && w.len <= 1.2) { const t = (w.t || 0.25) / 2 * U; out.push({ minX: Math.min(w.a.x, w.b.x) - t, minY: Math.min(w.a.y, w.b.y) - t, maxX: Math.max(w.a.x, w.b.x) + t, maxY: Math.max(w.a.y, w.b.y) + t }); }
        // the same column found twice (outline and hatch) is kept once
        const uniq = []; for (const b of out) { const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2; if (!uniq.some(q => Math.abs((q.minX + q.maxX) / 2 - cx) < 0.1 * U && Math.abs((q.minY + q.maxY) / 2 - cy) < 0.1 * U)) uniq.push(b); }
        out.length = 0; out.push(...uniq);
        for (const f of des.floors) {
            const m = 1 * U; f.cols = out.filter(b => (b.minX + b.maxX) / 2 > f.box.minX - m && (b.minX + b.maxX) / 2 < f.box.maxX + m && (b.minY + b.maxY) / 2 > f.box.minY - m && (b.minY + b.maxY) / 2 < f.box.maxY + m);
            f.doors = []; const seen = new Set(); for (const r of f.rooms) for (const dd of r.doors) if (dd.p1 && dd.p2 && !seen.has(dd)) { seen.add(dd); f.doors.push(dd); }
        }
        // the same point of the building on every plan: plans are lined up on their columns, which run through all floors;
        // without enough columns, on the lower-left corner of the plan
        const colPts = f => f.cols.slice(0, 90).map(b => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }));
        const cornerPts = f => { const o = [], seen = new Set(); for (const r of f.rooms) for (const v of r.poly) { const k = Math.round(v.x / (0.1 * U)) + ',' + Math.round(v.y / (0.1 * U)); if (!seen.has(k)) { seen.add(k); o.push(v); } } return o.slice(0, 160); };
        const f0 = des.floors[0], tol = 0.2 * U, key = (x, y) => Math.round(x / tol) + ',' + Math.round(y / tol);
        const match = (cf, c0) => {
            const grid = new Set(); for (const c of c0) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) grid.add(key(c.x + i * tol, c.y + j * tol));
            let best = 0, shift = null;
            for (const a of cf) for (const b of c0) { const sx = a.x - b.x, sy = a.y - b.y; let n = 0; for (const q of cf) if (grid.has(key(q.x - sx, q.y - sy))) n++; if (n > best) { best = n; shift = { x: sx, y: sy }; } }
            return { best, shift };
        };
        des.floors.forEach((f, i) => {
            f.org = { x: f.box.minX, y: f.box.minY }; f.aligned = i === 0 ? 'base' : 'outline';
            if (i === 0) return;
            let m = null, how = '';
            const a = colPts(f), b = colPts(f0);
            if (a.length >= 4 && b.length >= 4) { const q = match(a, b); if (q.shift && q.best >= 4 && q.best >= 0.4 * Math.min(a.length, b.length)) { m = q; how = 'columns'; } }
            if (!m) { const a2 = cornerPts(f), b2 = cornerPts(f0); if (a2.length >= 6 && b2.length >= 6) { const q = match(a2, b2); if (q.shift && q.best >= 6 && q.best >= 0.3 * Math.min(a2.length, b2.length)) { m = q; how = 'walls'; } } }
            if (m) { f.org = { x: f0.box.minX + m.shift.x, y: f0.box.minY + m.shift.y }; f.aligned = how; f.matched = m.best; }
        });
    }
    const inCol = (fl, p, pad) => (fl.cols || []).some(b => p.x > b.minX - pad && p.x < b.maxX + pad && p.y > b.minY - pad && p.y < b.maxY + pad);
    /** A pipe piece is blocked when it passes through a column or across a door opening. */
    function blockedSeg(fl, a, b, U) {
        for (const c of fl.cols || []) if (segBox(a, b, { minX: c.minX - 0.03 * U, minY: c.minY - 0.03 * U, maxX: c.maxX + 0.03 * U, maxY: c.maxY + 0.03 * U })) return true;
        for (const dd of fl.doors || []) if (segSeg(a, b, dd.p1, dd.p2)) return true;
        return false;
    }
    const blockedPath = (fl, pts, U) => { for (let i = 1; i < pts.length; i++) if (blockedSeg(fl, pts[i - 1], pts[i], U)) return true; return false; };
    /** Shortest square route from a to b on a grid, keeping off columns and door openings; null when there is none. */
    function gridRoute(fl, a, b, U) {
        const span = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / U, step = (span > 12 ? 0.3 : 0.15) * U, pad = 1.5 * U;
        const x0 = Math.min(a.x, b.x) - pad, y0 = Math.min(a.y, b.y) - pad, nx = Math.ceil((Math.abs(a.x - b.x) + 2 * pad) / step) + 1, ny = Math.ceil((Math.abs(a.y - b.y) + 2 * pad) / step) + 1;
        if (nx * ny > 60000) return null;
        const cell = p => [Math.round((p.x - x0) / step), Math.round((p.y - y0) / step)], pt = (i, j) => ({ x: x0 + i * step, y: y0 + j * step });
        const bad = new Uint8Array(nx * ny);
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const p = pt(i, j); if (inCol(fl, p, 0.08 * U) || (fl.doors || []).some(dd => ptSeg(p, dd.p1, dd.p2) < 0.14 * U)) bad[j * nx + i] = 1; }
        const [si, sj] = cell(a), [ti, tj] = cell(b); bad[sj * nx + si] = 0; bad[tj * nx + ti] = 0;
        const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], N = nx * ny * 4, cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1);
        const heap = []; const push = (c, k) => { heap.push([c, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
        const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
        for (let dir = 0; dir < 4; dir++) { const k = (sj * nx + si) * 4 + dir; cost[k] = 0; push(0, k); }
        let end = -1;
        while (heap.length) {
            const [c, k] = pop(); if (c > cost[k]) continue;
            const dir = k & 3, ci = (k >> 2) % nx, cj = Math.floor((k >> 2) / nx);
            if (ci === ti && cj === tj) { end = k; break; }
            for (let nd = 0; nd < 4; nd++) { if (((nd + 2) & 3) === dir && c > 0) continue; const i2 = ci + DX[nd], j2 = cj + DY[nd]; if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny || bad[j2 * nx + i2]) continue; const k2 = (j2 * nx + i2) * 4 + nd, c2 = c + 1 + (nd === dir ? 0 : 1.5); if (c2 < cost[k2]) { cost[k2] = c2; from[k2] = k; push(c2, k2); } }
        }
        if (end < 0) return null;
        const cells = []; for (let k = end; k >= 0; k = from[k]) cells.push(k); cells.reverse();
        const out = [a]; let pd = -1;
        for (let q = 1; q < cells.length; q++) { const dir = cells[q] & 3; if (pd >= 0 && dir !== pd) { const pk = cells[q - 1] >> 2; out.push(pt(pk % nx, Math.floor(pk / nx))); } pd = dir; }
        out.push(b);
        // square the first and last piece onto the grid line
        if (out.length > 2) { const f = out[1]; out[1] = Math.abs(f.x - a.x) < Math.abs(f.y - a.y) ? { x: a.x, y: f.y } : { x: f.x, y: a.y }; const l = out[out.length - 2]; out[out.length - 2] = Math.abs(l.x - b.x) < Math.abs(l.y - b.y) ? { x: b.x, y: l.y } : { x: l.x, y: b.y }; }
        return out;
    }
    /** Square route from a to b: straight or one corner when that is clear, round the obstacles otherwise. */
    function safeRoute(fl, a, b, U, stat) {
        const cands = (Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6) ? [[a, b]] : [[a, { x: b.x, y: a.y }, b], [a, { x: a.x, y: b.y }, b]];
        for (const c of cands) if (!blockedPath(fl, c, U)) return c;
        const g = gridRoute(fl, a, b, U);
        if (g && !blockedPath(fl, g, U)) { if (stat) stat.round++; return g; }
        if (stat) stat.stuck++;
        return g || cands[0];
    }
    /** True when the wall along this edge of the room has no other room behind it. */
    function outsideEdge(fl, room, e, U) {
        const m = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
        for (const t of [0.5, 1.0]) { const p = { x: m.x - e.nx * t * U, y: m.y - e.ny * t * U }; if (fl.rooms.some(r => r !== room && inPoly(p, r.poly))) return false; }
        return true;
    }

    // ── wet rooms: fixtures side by side along the walls ─────────────────
    const FW = { SH: 0.85, BT: 1.65, WC: 0.5, BD: 0.45, UR: 0.45, HB: 0.55, KS: 0.9 };       // width along the wall, m
    const FDEPTH = { SH: 0.85, BT: 0.75, WC: 0.7, BD: 0.6, UR: 0.35, HB: 0.42, KS: 0.55 };   // out from the wall, m
    function wetLayout(room, cats, U, taken, stackAt) {
        const E = room.E, per = E.reduce((t, e) => t + e.len, 0), order = stackAt ? ['WC', 'BD', 'UR', 'BT', 'SH', 'KS', 'HB'] : ['BT', 'SH', 'WC', 'BD', 'UR', 'KS', 'HB'];
        const list = cats.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b)); if (!list.length) return [];
        // stretches of wall that must stay free: doors (with the leaf), fixtures already there
        const start = []; let acc = 0; for (const e of E) { start.push(acc); acc += e.len; }
        const sOf = p => { let bi = 0, bd = Infinity, bs = 0; E.forEach((e, i) => { const t = Math.max(0, Math.min(e.len, (p.x - e.a.x) * e.ux + (p.y - e.a.y) * e.uy)), q = { x: e.a.x + e.ux * t, y: e.a.y + e.uy * t }, dd = dist(p, q); if (dd < bd) { bd = dd; bi = i; bs = start[i] + t; } }); return bs; };
        const keepOut = [];
        for (const dd of room.doors) if (dd.mid) keepOut.push([sOf(dd.mid), (dd.w / 2 + 0.3) * U]);
        for (const f of taken) keepOut.push([sOf(f), ((FW[f.cat] || 0.6) / 2 + 0.1) * U]);
        if (stackAt && room.poly && inPoly(stackAt, room.poly)) keepOut.push([sOf(stackAt), 0.3 * U]);
        const hit = (s, half) => keepOut.find(k => { let dlt = Math.abs(s - k[0]); dlt = Math.min(dlt, per - dlt); return dlt < half + k[1]; });
        // start in the corner farthest from the door, and go round the way that has the longer first wall
        const door = room.doors.find(dd => dd.mid), ref = door ? door.mid : room.poly[0];
        let v0 = 0, vd = -1; E.forEach((e, i) => { const dd = stackAt ? -dist(e.a, stackAt) : dist(e.a, ref); if (dd > vd || vd === -1 && i === 0) { vd = dd; v0 = i; } });
        if (stackAt) { let bd = Infinity; E.forEach((e, i) => { const dd = dist(e.a, stackAt); if (dd < bd) { bd = dd; v0 = i; } }); }
        const free = (per - keepOut.reduce((t, k) => t + 2 * k[1], 0)) / U, need = list.reduce((t, c) => t + FW[c] + 0.12, 0);
        const sc = need > free * 0.92 ? Math.max(0.6, free * 0.92 / need) : 1;
        const tryDir = dir => {
            const out = []; let s = start[v0] + (dir > 0 ? 0 : 0), prevDepth = 0, travelled = 0;
            for (const cat of list) {
                const w = FW[cat] * sc * U, dep = FDEPTH[cat] * sc * U; let placed = null;
                for (let guard = 0; guard < 80 && travelled < per; guard++) {
                    const c = ((s + dir * (w / 2 + 0.06 * U)) % per + per) % per;
                    let ei = E.findIndex((e, i) => c >= start[i] - 1e-6 && c <= start[i] + e.len + 1e-6); if (ei < 0) ei = 0;
                    const e = E[ei], lo = start[ei] + prevDepthAt(out, ei, dir, e, start), hi = start[ei] + e.len;
                    const t = c - start[ei];
                    if (t - w / 2 < (dir > 0 ? cornerClear(out, e, U) : 0.04 * U) - 1e-6 || t + w / 2 > e.len - (dir > 0 ? 0.04 * U : cornerClear(out, e, U)) + 1e-6 || e.len < w + 0.1 * U) { const jump = dir > 0 ? (start[ei] + e.len) - s + 0.001 * U : s - start[ei] + 0.001 * U; const stepv = Math.max(0.08 * U, Math.min(jump, 0.15 * U)); s += dir * stepv; travelled += stepv; continue; }
                    const k = hit(c, w / 2); if (k) { s += dir * 0.12 * U; travelled += 0.12 * U; continue; }
                    placed = { cat, e, t, c, w, dep }; break;
                }
                if (!placed) return null;
                out.push(placed); s = placed.c + dir * (placed.w / 2 + 0.06 * U); travelled += placed.w + 0.12 * U;
            }
            return out;
        };
        function prevDepthAt() { return 0; }
        // keep clear of the fixture standing on the wall round the corner
        function cornerClear(out, e, U2) { let m = 0.04 * U2; for (const p of out) if (p.e !== e) { const near = Math.min(dist(e.a, { x: p.e.a.x + p.e.ux * p.t, y: p.e.a.y + p.e.uy * p.t }), dist(e.b, { x: p.e.a.x + p.e.ux * p.t, y: p.e.a.y + p.e.uy * p.t })); if (near < p.w / 2 + p.dep) m = Math.max(m, p.dep + 0.08 * U2); } return m; }
        const first = E[v0], back = E[(v0 - 1 + E.length) % E.length];
        const plan = (first.len >= back.len ? [1, -1] : [-1, 1]).map(tryDir).find(Boolean);
        if (!plan) return null;
        const deg = 180 / Math.PI;
        return plan.map(p => {
            const e = p.e, wx = e.a.x + e.ux * p.t, wy = e.a.y + e.uy * p.t, aN = Math.atan2(e.ny, e.nx) * deg, aE = Math.atan2(e.uy, e.ux) * deg;
            const off = ({ WC: 0.5, BD: 0.32, HB: 0.03, UR: 0.03, SH: 0.44, BT: 0.39, KS: 0.29 })[p.cat] * sc * U;
            const rot = ({ WC: aN + 90, BD: aN + 90, HB: aN - 90, UR: aN - 90, SH: aE, BT: aE - 90, KS: aE })[p.cat];
            return { cat: p.cat, x: wx + e.nx * off, y: wy + e.ny * off, rot, s: sc, wall: { x: wx, y: wy }, e, room };
        });
    }

    // ══ 2. Electrical ═════════════════════════════════════════════════════
    const CABLE = [[1.5, 17.5, 29], [2.5, 24, 18], [4, 32, 11], [6, 41, 7.3], [10, 57, 4.4], [16, 76, 2.8], [25, 101, 1.75], [35, 125, 1.25], [50, 151, 0.93], [70, 192, 0.63], [95, 232, 0.46], [120, 269, 0.38], [150, 300, 0.31], [185, 341, 0.26], [240, 400, 0.21], [300, 458, 0.185]];   // mm², A (B1, 2 loaded), mV/A/m
    const MCB = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500];
    const TRAFO = [50, 100, 160, 200, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500];
    const STDMM = CABLE.map(c => c[0]);
    const mcbFor = a => MCB.find(x => x >= a) || 2500;
    const cableFor = a => CABLE.find(c => c[1] >= a) || CABLE[CABLE.length - 1];
    /** Incoming cable: one cable while the table reaches, then parallel 240 mm² cables at 80 % each (grouping). */
    const incomer = a => { const c = CABLE.find(q => q[1] >= a); return c ? { mm2: c[0], runs: 1 } : { mm2: 240, runs: Math.ceil(a / (400 * 0.8)) }; };

    function lightGrid(room, n, U) {
        const bb = room.bb, W = bb.maxX - bb.minX, H = bb.maxY - bb.minY, c = centroid(room.poly), ok = p => inPoly(p, room.poly);
        const mid = ok(c) ? c : (room.at && ok(room.at) ? room.at : c);
        if (n <= 1) return [mid];
        let best = [];
        for (let extra = 0; extra < 3 && best.length < n; extra++) {
            const cols = Math.max(1, Math.round(Math.sqrt((n + extra) * W / Math.max(H, 1e-6)))), rows = Math.ceil((n + extra) / cols), pts = [];
            for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const p = { x: bb.minX + W * (q + 0.5) / cols, y: bb.minY + H * (r + 0.5) / rows }; if (ok(p) && room.E.every(e => Math.abs((p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny) > 0.35 * U || true)) pts.push(p); }
            if (pts.length > best.length) best = pts;
        }
        if (best.length < n) {
            const along = W >= H, line = [];
            for (let q = 0; q < n; q++) { const p = along ? { x: bb.minX + W * (q + 0.5) / n, y: (bb.minY + bb.maxY) / 2 } : { x: (bb.minX + bb.maxX) / 2, y: bb.minY + H * (q + 0.5) / n }; if (ok(p)) line.push(p); }
            if (line.length > best.length) best = line;
        }
        // an L-shaped or broken room: the points are spread over whatever of it is clear of the walls, each as far from the others as it can be
        if (best.length < n) {
            const cand = [], N = 14;
            for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) { const p = { x: bb.minX + W * (q + 0.5) / N, y: bb.minY + H * (r + 0.5) / N }; if (ok(p)) cand.push(p); }
            const clear = cand.filter(p => room.E.every(e => Math.abs((p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny) > 0.3 * U)), pool = clear.length >= n ? clear : cand;
            if (pool.length >= n) {
                const pick = [pool.reduce((m, p) => (Math.hypot(p.x - mid.x, p.y - mid.y) < Math.hypot(m.x - mid.x, m.y - mid.y) ? p : m), pool[0])];
                while (pick.length < n) { let far = null, fd = -1; for (const p of pool) { const dd = Math.min(...pick.map(q => Math.hypot(p.x - q.x, p.y - q.y))); if (dd > fd) { fd = dd; far = p; } } pick.push(far); }
                best = pick;
            }
        }
        if (!best.length) return [mid];
        return nearestOrder(mid, best).slice(0, n);
    }
    function switchAt(room, U, outside) {
        if (!room) throw new Error('No rooms could be read on one of the plans. The services design needs rooms with closed walls and a name in each.');
        const d0 = room.doors.slice().sort((a, b) => (a.ext ? 1 : 0) - (b.ext ? 1 : 0) || b.w - a.w)[0];
        if (!d0 || !d0.p1 || !d0.p2) { const p = onPerimeter(room.E, 0.4 * U, 0.1 * U); return { x: p.x, y: p.y, rot: p.rot }; }
        const L = dist(d0.p1, d0.p2) || 1, ux = (d0.p2.x - d0.p1.x) / L, uy = (d0.p2.y - d0.p1.y) / L;
        const base = { x: d0.p2.x + ux * 0.25 * U, y: d0.p2.y + uy * 0.25 * U }, nx = -uy, ny = ux, off = 0.22 * U;
        const A = { x: base.x + nx * off, y: base.y + ny * off }, B = { x: base.x - nx * off, y: base.y - ny * off };
        let inA = inPoly(A, room.poly), inB = inPoly(B, room.poly);
        if (inA === inB) { const c = centroid(room.poly); inA = dist(A, c) < dist(B, c); inB = !inA; }
        const pick = (inA !== !!outside) ? A : B, s = pick === A ? 1 : -1;
        return { x: pick.x, y: pick.y, rot: Math.atan2(ny * s, nx * s) * 180 / Math.PI - 90, door: d0 };
    }
    function wallSpots(room, n, U, avoid) {
        const per = room.E.reduce((t, e) => t + e.len, 0), out = []; if (n <= 0) return out;
        const clear = p => room.doors.every(dd => !dd.mid || dist(p, dd.mid) > (dd.w / 2 + 0.45) * U) && avoid.every(a => dist(p, a) > 0.5 * U);
        for (let i = 0; i < n; i++) {
            let s = per * (i + 0.5) / n, p = null;
            for (let t = 0; t < 12; t++) { const q = onPerimeter(room.E, s + (t % 2 ? -1 : 1) * Math.ceil(t / 2) * 0.35 * U, 0.1 * U); if (clear(q) && q.e.len > 0.5 * U) { p = q; break; } }
            if (!p) p = onPerimeter(room.E, s, 0.1 * U);
            out.push(p); avoid.push(p);
        }
        return out;
    }

    /** A run through the points with square corners; inside a room the corner is kept inside it. */
    function square(pts, room) {
        const out = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i];
            if (Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.y - b.y) > 1e-6) { const e1 = { x: b.x, y: a.y }, e2 = { x: a.x, y: b.y }; out.push(room && !inPoly(e1, room.poly) && inPoly(e2, room.poly) ? e2 : e1); }
            out.push(b);
        }
        return out;
    }
    function electrical(des, o) {
        const U = des.U, boards = [], checks = [];
        const multi = des.floors.length > 1 || des.floors.some(f => f.floors > 1), dwelling = des.floors.some(f => f.rooms.some(r => r.kind === 'bed'));
        const nKitchen = des.floors.reduce((t, f) => t + (f.rooms.some(r => r.kind === 'kitchen') ? f.floors : 0), 0), apartments = nKitchen > 1;   // more than one kitchen: one dwelling per floor
        // where a board may stand on every floor: a free piece of wall, circulation space first
        const spotsOf = fl => {
            const tiers = [['corridor', 'stair'], ['living', 'dining'], ['room', 'office', 'shop', 'store', 'garage', 'classroom'], ['bed']], out = [];
            fl.rooms.forEach(r => {
                const ti = tiers.findIndex(t => t.includes(r.kind)); if (ti < 0 || /lift|elevator|shaft|duct/i.test(r.name)) return;      // never in a lift well or a duct
                const per = r.E.reduce((t, e) => t + e.len, 0);
                for (let sv = 0.2 * U; sv < per; sv += 0.3 * U) {
                    const p = onPerimeter(r.E, sv, 0.1 * U); if (p.e.len < 0.9 * U) continue;
                    const t = (p.x - p.e.a.x) * p.e.ux + (p.y - p.e.a.y) * p.e.uy; if (t < 0.4 * U || t > p.e.len - 0.4 * U) continue;
                    if (r.doors.some(dd => dd.mid && (dist(p, dd.mid) < (dd.w / 2 + 0.45) * U || (dd.p1 && dist(p, dd.p1) < (dd.w + 0.2) * U)))) continue;      // not at a door, not behind its leaf
                    if (r.windows.some(w => w.p1 && w.p2 && ptSeg(p, w.p1, w.p2) < 0.45 * U)) continue;
                    if (inCol(fl, p, 0.35 * U)) continue;
                    out.push({ x: p.x, y: p.y, rot: p.rot, room: r, tier: ti, rel: { x: (p.x - fl.org.x) / U, y: (p.y - fl.org.y) / U } });
                }
            });
            return out;
        };
        const spots = des.floors.map(spotsOf), fg = des.floors[0];
        const entr0 = (fg.doors || []).filter(dd => dd.ext && dd.mid).sort((a, b) => b.w - a.w)[0] || fg.rooms.filter(r => r.kind === 'corridor' || r.kind === 'living').flatMap(r => r.doors).filter(dd => dd.mid).sort((a, b) => b.w - a.w)[0];
        const loadOf = fl => { const sumA = fl.rooms.reduce((t, r) => t + r.area, 0) || 1; return fl.rooms.reduce((t, r) => { const c = centroid(r.poly); return { x: t.x + c.x * r.area / sumA, y: t.y + c.y * r.area / sumA }; }, { x: 0, y: 0 }); };
        // the riser: the ground-floor place that has a free wall above it on the most floors, then the one nearest the entrance
        let riser = null, rn = -1, rs = Infinity;
        const low = list => { const m = Math.min(...list.map(q => q.tier)); return list.filter(q => q.tier <= Math.max(1, m)); };      // corridor, stair, living, dining when there is one; else the next kind
        for (const c of (spots[0].length ? low(spots[0]) : [])) { let n = 0; for (let i = 1; i < spots.length; i++) if (spots[i].some(q => q.tier <= 1 && Math.hypot(q.rel.x - c.rel.x, q.rel.y - c.rel.y) < 0.8)) n++; const sc = c.tier * 4 + (entr0 ? dist(c, entr0.mid) / U * 0.5 : 0) + dist(c, loadOf(fg)) / U * 0.1; if (n > rn || (n === rn && sc < rs)) { rn = n; rs = sc; riser = c; } }
        des.floors.forEach((fl, i) => {
            const L = loadOf(fl), tgt = riser ? { x: fl.org.x + riser.rel.x * U, y: fl.org.y + riser.rel.y * U } : L;
            let best = null, bs = Infinity;
            for (const q of (spots[i].length ? low(spots[i]) : [])) { const dd = dist(q, tgt) / U, sc = (dd < 0.8 ? dd - 20 : q.tier * 4 + dd * 0.6) + dist(q, L) / U * 0.1; if (sc < bs) { bs = sc; best = q; } }
            fl.boardSpot = best; fl.boardTarget = tgt;
        });
        des.floors.forEach((fl, fi) => {
            const pts = [], wires = [], tags = [], used = [];
            if (fl.boardSpot) used.push(fl.boardSpot);
            const add = (cat, p, room, extra) => { const it = Object.assign({ cat, x: p.x, y: p.y, rot: p.rot || 0, room: room ? room.id : null }, extra || {}); pts.push(it); used.push(it); return it; };
            // points in every room
            for (const r of fl.rooms) {
                // in a dwelling the kitchen, store and laundry get ceiling fittings like the other rooms (battens are for offices, shops, garages)
                const K = r.K, batten = K.batten && !(dwelling && /kitchen|store|laundry/.test(r.kind)), lm = (K.batten ? o.battenLm : o.lampLm);      // a dwelling kitchen: an LED panel of the batten's output, drawn as a ceiling point
                const nL = r.ov.lights !== undefined ? +r.ov.lights : Math.max(1, Math.ceil(r.area * K.lux / (lm * o.UF * o.MF) - 0.08));
                r.el = { lights: [], sockets: [], sw: null, lux: K.lux, lm };
                const lc = K.wall ? 'L_WALL' : batten ? 'L_FLUO' : 'L_CEIL';
                if (K.wall) wallSpots(r, nL, U, used).forEach(p => r.el.lights.push(add(lc, p, r)));
                else lightGrid(r, nL, U).forEach(p => r.el.lights.push(add(lc, p, r)));
                r.el.luxGot = r.area > 0 ? Math.round(r.el.lights.length * lm * o.UF * o.MF / r.area) : 0;
                if (r.el.lights.length) { const s = switchAt(r, U, !!K.wet); const twoWay = r.kind === 'stair' || (dwelling && r.ov.lights === undefined && (r.kind === 'bed' || (r.kind === 'corridor' && r.area >= 6))); r.el.sw = add(twoWay ? 'SW_2W' : r.el.lights.length > 3 ? 'SW_2' : 'SW_1', s, r); if (twoWay) { const s2 = onPerimeter(r.E, r.E.reduce((t, e) => t + e.len, 0) / 2, 0.1 * U); r.el.sw2 = add('SW_2W', s2, r); } }
                // Wall bracket lights, beside the ceiling points, as issued residential drawings have them (counted on four sets):
                // bedside lights in bedrooms (two in a large one), two to four round a living room, one at the mirror of a
                // bathroom or toilet, one on a stair, a second on a large balcony.
                if (dwelling && r.ov.lights === undefined) {
                    const nW = r.kind === 'bed' ? (r.area > 14 ? 2 : 1) : r.kind === 'living' ? (r.area >= 20 ? 4 : 2) : r.kind === 'dining' && r.area >= 12 ? 1 : (K.wet && r.kind !== 'laundry' && r.area >= 1.8) || r.kind === 'stair' ? 1 : r.kind === 'balcony' && r.area > 6 && r.el.lights.length < 2 ? 1 : 0;
                    if (nW) { const spots = wallSpots(r, nW, U, used); r.el.wallLights = spots.filter(Boolean).map(w => add('L_WALL', w, r)); r.el.lights.push(...r.el.wallLights); r.el.wallLight = r.el.wallLights[0]; }
                }
                let nS = r.ov.sockets !== undefined ? +r.ov.sockets : K.sock + (r.kind === 'living' && r.area > 20 ? Math.floor((r.area - 20) / 10) : 0) + (r.kind === 'office' ? Math.max(0, Math.ceil(r.area / 5) - 2) : 0) + (r.kind === 'shop' ? Math.max(0, Math.ceil(r.area / 10) - 2) : 0) + (r.kind === 'bed' && r.area > 14 ? 1 : 0);
                wallSpots(r, nS, U, used).forEach(p => r.el.sockets.push(add('SO_1', p, r)));
                const side = (cat, extra) => { const base = r.el.sockets[0] || onPerimeter(r.E, 0.8 * U, 0.1 * U), e = base.e || r.E[0]; const p = { x: base.x + e.ux * 0.35 * U * (pts.filter(q => q.room === r.id && /TV|DATA/.test(q.cat)).length + 1), y: base.y + e.uy * 0.35 * U * (pts.filter(q => q.room === r.id && /TV|DATA/.test(q.cat)).length + 1), rot: base.rot }; return add(cat, p, r, extra); };
                const tv = r.ov.tv !== undefined ? +r.ov.tv : (K.tv || (r.kind === 'bed' ? 1 : 0)), data = r.ov.data !== undefined ? +r.ov.data : (K.data || (r.kind === 'bed' ? 1 : 0));
                for (let i = 0; i < tv; i++) side('TV'); for (let i = 0; i < data; i++) side('DATA');
                if (K.cooker && r.ov.cooker !== 0) r.el.cooker = add('SO_20', wallSpots(r, 1, U, used)[0], r, { use: 'cooker' });
                if (K.heater && r.ov.heater !== 0) r.el.heater = add('SO_20', wallSpots(r, 1, U, used)[0], r, { use: 'heater' });
            }
            // Outside wall lights on the lowest floor of a dwelling: one beside every outside door, and enough along the
            // outside walls for one every 12 m or so (issued sets show them all round the house). Each is wired with the room behind it.
            if (dwelling && fi === 0) {
                const outs = []; let per = 0;
                for (const r of fl.rooms) { if (r.kind === 'balcony' || !r.el || r.open) continue; for (const e of r.E) if (e.len > 1.2 * U && outsideEdge(fl, r, e, U)) { outs.push({ r, e }); per += e.len; } }
                const put = [], far = p => put.every(q => dist(q, p) > 4 * U), at = (o, t) => ({ x: o.e.a.x + o.e.ux * t - o.e.nx * 0.25 * U, y: o.e.a.y + o.e.uy * t - o.e.ny * 0.25 * U, rot: Math.atan2(-o.e.ny, -o.e.nx) * 180 / Math.PI - 90 });
                for (const o of outs) for (const dd of o.r.doors || []) {
                    if (!dd.mid) continue;
                    const t = (dd.mid.x - o.e.a.x) * o.e.ux + (dd.mid.y - o.e.a.y) * o.e.uy, off = Math.abs((dd.mid.x - o.e.a.x) * o.e.nx + (dd.mid.y - o.e.a.y) * o.e.ny);
                    if (t < 0 || t > o.e.len || off > 0.35 * U) continue;
                    const p = at(o, Math.min(o.e.len - 0.2 * U, t + (dd.w / 2 + 0.4) * U)); if (far(p)) { put.push(p); const it = add('L_WALL', p, o.r, { outside: true }); o.r.el.lights.push(it); }
                }
                const want = Math.min(12, Math.max(put.length, Math.ceil(per / U / 12)));
                for (const o of outs.slice().sort((a, b) => b.e.len - a.e.len)) { if (put.length >= want) break; const p = at(o, o.e.len / 2); if (far(p)) { put.push(p); const it = add('L_WALL', p, o.r, { outside: true }); o.r.el.lights.push(it); } }
                if (put.length) checks.push(fl.title + ': ' + put.length + ' wall light(s) are placed on the outside walls (at the outside doors and along the walls). Move or remove them to suit the compound lighting.');
            }
            // the board: on the riser chosen above
            let bp = fl.boardSpot; const target = fl.boardTarget;
            if (!bp) { const r = fl.rooms.find(q => !q.K.wet) || fl.rooms[0], q = switchAt(r, U, false); bp = Object.assign({ room: r }, q); checks.push(fl.title + ': no free wall was found for the board – it is put by a door of ' + r.name + '; move it.'); }
            else {
                if (fi > 0 && dist(bp, target) > 1.2 * U) checks.push(fl.title + ': the board is ' + r1(dist(bp, target) / U) + ' m away from the one below' + (fl.aligned === 'outline' ? ' (this plan could not be lined up with the lowest plan, so the distance is approximate)' : ', because the wall above it is not free') + '. The feeder needs a horizontal run.');
                if (!['corridor', 'stair'].includes(bp.room.kind)) checks.push(fl.title + ': no corridor, hall or stair with a free wall was read on this plan, so the board is in ' + bp.room.name + '. Check the place.');
            }
            const hall = bp.room, dbPt = add('DB', { x: bp.x, y: bp.y, rot: bp.rot }, hall);
            const name = multi ? 'SDB-' + (fi === 0 ? 'G' : fi) : 'DB';
            // circuits
            const circuits = [], order = nearestOrder(dbPt, fl.rooms.map(r => ({ x: centroid(r.poly).x, y: centroid(r.poly).y, r }))).map(q => q.r);
            let cur = null, nl = 0;
            for (const r of order) {
                const all = r.el.lights; if (!all.length) continue;
                for (let i0 = 0; i0 < all.length; i0 += o.maxLights) {
                    const part = all.slice(i0, i0 + o.maxLights), n = part.length;
                    if (!cur || cur.n + n > o.maxLights) { cur = { id: 'L' + (++nl), type: 'light', n: 0, rooms: [], pts: [], W: 0 }; circuits.push(cur); }
                    cur.n += n; if (!cur.rooms.includes(r)) cur.rooms.push(r); cur.pts.push(...part); cur.W += n * o.lightW;
                }
            }
            // room after room, and round each room's walls in turn, so that the runs do not criss-cross the plan
            const socks = order.flatMap(r => r.el.sockets); let ns = 0;
            for (let i = 0; i < socks.length; i += o.maxSockets) { const part = socks.slice(i, i + o.maxSockets); circuits.push({ id: 'S' + (++ns), type: 'socket', n: part.length, pts: part, W: part.length * o.socketVA, rooms: [] }); }
            let nd = 0;
            for (const p of pts.filter(q => q.cat === 'SO_20')) circuits.push({ id: (p.use === 'cooker' ? 'C' : 'H') + (++nd), type: p.use, n: 1, pts: [p], W: p.use === 'cooker' ? o.cookerW : o.heaterW, rooms: [] });
            // wiring and sizes
            for (const c of circuits) {
                let run = 0;
                if (c.type === 'light') {
                    let prev = dbPt;
                    c.rooms.forEach((r, i) => {
                        const ls = nearestOrder(prev, r.el.lights);
                        // the cable length is that of the route along the walls and ceiling; the line on the plan is a curve from point to point
                        const lp = square([prev].concat(ls), r), curve = (list, b) => list.map((q, k) => (k < list.length - 1 ? { x: q.x, y: q.y, b } : { x: q.x, y: q.y }));
                        // a long run to the first point of a room follows the walls; from point to point inside the room it is a curve
                        if (dist(prev, ls[0]) > 4.5 * U) { wires.push({ layer: 'E-LIGHT-LINE', pts: square([prev, ls[0]], r) }); if (ls.length > 1) wires.push({ layer: 'E-LIGHT-LINE', pts: curve(ls, 0.16) }); }
                        else wires.push({ layer: 'E-LIGHT-LINE', pts: curve([prev].concat(ls), 0.16) });
                        run += pathLen(lp);
                        if (r.el.sw) { const near = nearestOrder(r.el.sw, r.el.lights)[0]; wires.push({ layer: 'E-LIGHT-LINE', pts: curve([r.el.sw, near], 0.28) }); run += dist(r.el.sw, near); }
                        if (r.el.sw2) { const near = nearestOrder(r.el.sw2, r.el.lights)[0]; wires.push({ layer: 'E-LIGHT-LINE', pts: curve([r.el.sw2, near], 0.28) }); }
                        if (i === 0) tags.push({ t: name + '/' + c.id, a: prev, b: ls[0] });
                        prev = ls[0];
                    });
                } else {
                    const chain = square([dbPt].concat(c.pts), null); wires.push({ layer: 'E-POWER-LINE', pts: chain }); run = pathLen(chain);
                    tags.push({ t: name + '/' + c.id, a: dbPt, b: c.pts[0] });
                }
                c.len = run / U + 2.5;                                  // drawn run + drops
                c.Ib = c.W / 230;
                const need = c.type === 'light' ? 10 : c.type === 'socket' ? 16 : mcbFor(c.Ib / 0.8);
                c.In = Math.max(need, mcbFor(c.Ib)); if (c.type === 'light' && c.Ib > 10) checks.push(name + ' ' + c.id + ': lighting load ' + r1(c.Ib) + ' A is more than the 10 A circuit – reduce the points per circuit');
                let cab = cableFor(Math.max(c.In, c.type === 'light' ? 0 : 16)); if (c.type !== 'light' && cab[0] < 2.5) cab = CABLE[1];
                const lim = o.vdFinal, eff = c.n > 1 ? 0.5 : 1;                       // ES-10 cl. 4.5.4: 4 % in all, feeder + final circuit
                const vd = cb => cb[2] * c.Ib * c.len * eff / 1000 / 230 * 100;
                while (vd(cab) > lim && CABLE.indexOf(cab) < CABLE.length - 1) cab = CABLE[CABLE.indexOf(cab) + 1];
                c.mm2 = cab[0]; c.Iz = cab[1]; c.vd = r2(vd(cab)); c.rcd = c.type !== 'light' || dwelling || c.rooms.some(r => r.K.wet);      // IEC 60364-4-41 cl. 411.3.3, 411.3.4; 7-701
                c.desc = c.type === 'light' ? c.n + ' light points – ' + [...new Set(c.rooms.map(r => r.name))].slice(0, 4).join(', ') : c.type === 'socket' ? c.n + ' socket outlets' : c.type === 'cooker' ? 'Cooker' : 'Water heater';
            }
            // demand of the board (amps at 230 V)
            const A = t => circuits.filter(c => c.type === t).map(c => c.Ib);
            const sA = A('socket').sort((a, b) => b - a), cook = A('cooker');
            const demand = A('light').reduce((s, v) => s + v, 0) * 0.66 + (sA[0] || 0) + sA.slice(1).reduce((s, v) => s + v, 0) * 0.4 + cook.reduce((s, v) => s + (v > 10 ? 10 + 0.3 * (v - 10) : v), 0) + A('heater').reduce((s, v) => s + v, 0);
            const connected = circuits.reduce((s, c) => s + c.W, 0);
            // ES-10 cl. 6.5.1 / 6.5.2: a dwelling's demand from its living area, Injera Mitad, stove and water heaters
            let esW = 0; const livA = fl.rooms.reduce((t, r) => t + (r.kind === 'balcony' || r.kind === 'garage' ? 0 : r.area), 0);
            if (dwelling && apartments) {
                const apartment = true;
                const basic = apartment ? 2500 + (livA > 45 ? 1500 : 0) + (livA > 90 ? 1000 * Math.ceil((livA - 90) / 90) : 0) : 2500 + (livA > 70 ? 1000 * Math.ceil((livA - 70) / 70) : 0);
                const hasKitchen = fl.rooms.some(r => r.kind === 'kitchen');
                esW = basic + (hasKitchen ? o.mitadW + 6000 : 0) + circuits.filter(c => c.type === 'heater').reduce((t, c) => t + c.W, 0);
            }
            const demandCirc = demand, esA = esW / 230, heatW = circuits.filter(c => c.type === 'heater').reduce((t, c) => t + c.W, 0);
            const cnt = {}; for (const p of pts) cnt[p.cat] = (cnt[p.cat] || 0) + 1;
            boards.push({ name, fi, rel: { x: (dbPt.x - fl.org.x) / U, y: (dbPt.y - fl.org.y) / U }, at: hall.name, floor: fl.title, floors: fl.floors, circuits, demandA: Math.max(demandCirc, esA), demandCirc, esW, livA, heatW, connectedW: connected, ways: Math.ceil((circuits.length + 2) * 1.2), pts, wires, tags, cnt, dbPt });
            for (const r of fl.rooms) if (r.el.luxGot < r.el.lux * 0.7) checks.push(fl.title + ' – ' + r.name + ': ' + r.el.luxGot + ' lx with ' + r.el.lights.length + ' point(s), ' + r.el.lux + ' lx wanted – add a point or use a brighter fitting');
        });
        // lift and water-pump motors, fed from the main board
        const storeys = des.floors.reduce((t, f) => t + f.floors, 0), height = storeys * o.storey;
        const motors = [];
        if (o.liftFrom > 0 && storeys >= o.liftFrom) motors.push({ id: 'LIFT', desc: 'Passenger lift, 8 persons (630 kg), 1 m/s', kW: storeys > 8 ? 11 : 7.5 });
        if (des.sn && des.sn.pump) motors.push({ id: 'PUMP', desc: 'Water transfer pump (duty and standby, one running)', kW: des.sn.pump.kW });
        for (const m of motors) {
            m.three = m.kW > 2.2; m.I = m.three ? m.kW * 1000 / (1.732 * 380 * 0.85 * 0.85) : m.kW * 1000 / (230 * 0.85 * 0.8);
            m.In = mcbFor(m.I * 1.25); m.mm2 = Math.max(2.5, cableFor(m.In)[0]); m.eqA = m.three ? m.I * 3 : m.I;
        }
        // feeders and the main board
        const units = []; boards.forEach(b => { for (let i = 0; i < b.floors; i++) units.push(b.demandA); }); units.sort((a, b) => b - a);
        const cascade = i => i === 0 ? 1 : i < 3 ? 0.65 : i < 5 ? 0.4 : i < 20 ? 0.25 : 0.1;            // ES-10 cl. 6.5.2(2)
        // one house on several floors (a single kitchen): ES-10 cl. 6.5.1 on the whole living area
        let houseW = 0;
        if (dwelling && !apartments) { const A = boards.reduce((t, b) => t + b.livA * b.floors, 0); houseW = 2500 + (A > 70 ? 1000 * Math.ceil((A - 70) / 70) : 0) + (nKitchen ? o.mitadW + 6000 : 0) + boards.reduce((t, b) => t + b.heatW * b.floors, 0); }
        const boardsA = dwelling && apartments && units.length > 1 ? units.reduce((t, a, i) => t + a * cascade(i), 0) : Math.max(units.reduce((t, a) => t + a, 0), houseW / 230);
        const total = boardsA + motors.reduce((t, m) => t + m.eqA, 0), three = total > o.threePhaseA || motors.some(m => m.three);
        boards.forEach(b => {
            const lenF = b.fi * o.storey + o.feederExtra, per = three && b.demandA > 32 ? b.demandA / 3 : b.demandA;
            b.phase = three && b.demandA > 32 ? 3 : 1; b.In = Math.max(mcbFor(per * 1.1), 32);
            let cab = cableFor(b.In); const vd = cb => cb[2] * per * lenF / 1000 / 230 * 100 * (b.phase === 3 ? 0.87 : 1);
            while (vd(cab) > o.vdFeeder && CABLE.indexOf(cab) < CABLE.length - 1) cab = CABLE[CABLE.indexOf(cab) + 1];
            b.feeder = { mm2: Math.max(cab[0], 6), len: lenF, vd: r2(vd(cab)), cores: b.phase === 3 ? 5 : 3 };
        });
        // three-phase: one board per phase where it can be, 15 % allowed for unbalance; never less than the largest board
        const perPhase = three ? Math.max(total / 3 * 1.15, ...boards.filter(b => b.phase === 1).map(b => b.demandA)) : total;
        const In = Math.max(mcbFor(perPhase * 1.1), ...boards.map(b => b.In), ...motors.map(m => m.In));
        const main = { demandA: total, lineA: three ? perPhase : total, kW: r1(total * 230 / 1000), three, In, perPhase, device: In <= 125 ? 'MCB' : In <= 630 ? 'MCCB' : 'ACB' };
        const inc = incomer(In); main.cable = Math.max(inc.mm2, 10); main.runs = inc.runs;
        // above the service size the utility gives at low voltage: own transformer, and capacitors to hold 0.95 power factor
        if (main.kW > o.transformerFrom) { main.transformer = TRAFO.find(t => t >= main.kW / 0.8) || 2500; main.kvar = Math.ceil(main.kW * 0.8 * (0.75 - 0.329) / 5) * 5; }
        // breaking capacity against the prospective fault current (IEC 60364-4-43 cl. 434.5.1)
        const ICU = [6, 10, 15, 25, 36, 50, 70]; main.kA = main.transformer ? (ICU.find(x => x >= main.transformer * 0.0361) || 70) : 10; main.boardKA = main.transformer ? Math.min(main.kA, 10) : 6;
        const single = boards.length === 1 && boards[0].floors === 1 && !motors.length;
        if (single) { boards[0].In = main.In; boards[0].phase = three ? 3 : 1; boards[0].feeder = { mm2: main.cable, len: o.feederExtra, vd: 0, cores: three ? 5 : 3 }; }
        // earthing: driven rods until the electrode resistance is low enough
        // ES-10 cl. 7.8.3.2: rods at least 3.0 m long, 3.0 m apart
        const Lr = 3.0, dr = 0.016, rod1 = o.soilRho / (2 * Math.PI * Lr) * (Math.log(8 * Lr / dr) - 1), FF = [1, 1.16, 1.29, 1.36, 1.4, 1.45, 1.5, 1.5, 1.55, 1.55, 1.6, 1.6];
        let nRod = 1; while (nRod < 12 && rod1 / nRod * FF[nRod - 1] > o.earthTarget) nRod++;
        const peOf = q => q <= 16 ? q : q <= 35 ? 16 : (STDMM.find(x => x >= q / 2) || 150), pe = peOf(main.cable);
        // ES-10 Table 7.1 by the largest service conductor; system earthing conductor at least 10 mm2 Cu (cl. 7.9.4(3)); bonding at least 2.5 mm2 (cl. 7.5.4)
        const t71 = q => q <= 16 ? [6, 2.5] : q <= 50 ? [16, 6] : q <= 150 ? [50, 16] : [70, 50], ec71 = t71(main.cable);
        const earth = { rho: o.soilRho, rod1: r1(rod1), n: nRod, R: r1(rod1 / nRod * FF[nRod - 1]), target: o.earthTarget, pe, conductor: Math.max(10, ec71[0]), bond: Math.max(2.5, ec71[1]) };
        earth.ok = earth.R <= o.earthTarget;
        // lightning: yearly strikes on the building against the tolerable number
        const tb = des.floors[des.floors.length - 1].box, Lb = (tb.maxX - tb.minX) / U, Wb = (tb.maxY - tb.minY) / U;
        const Ad = Lb * Wb + 6 * height * (Lb + Wb) + 9 * Math.PI * height * height, Nd = o.Ng * Ad * 1e-6 * 0.5, Nc = 1e-3, Eff = Nd > Nc ? 1 - Nc / Nd : 0;
        const cls = Eff > 0.98 ? 'I' : Eff > 0.95 ? 'II' : Eff > 0.9 ? 'III' : 'IV', LP = { I: [5, 10, 20], II: [10, 10, 30], III: [15, 15, 45], IV: [20, 20, 60] }[cls];
        const lps = { need: Nd > Nc, Ad: Math.round(Ad), Nd: +Nd.toFixed(4), Nc, E: r2(Eff), cls, mesh: '10 x 20', spacing: 20, sphere: LP[2], down: Math.max(2, Math.ceil(2 * (Lb + Wb) / 20)),   /* ES-10 cl. 7.16-7.18 (BS 6651) */ L: r1(Lb), W: r1(Wb), H: r1(height) };
        if (three) checks.push('Demand ' + r1(total) + ' A: a three-phase 380 V supply is taken (ES-10 cl. 6.4.1). Confirm the tariff and metering with the utility.');
        if (main.transformer) checks.push('Demand ' + main.kW + ' kVA is above ' + o.transformerFrom + ' kVA: a ' + main.transformer + ' kVA transformer and ' + main.kvar + ' kvar of capacitors are taken. The limit for a low-voltage service is the utility\'s to confirm.');
        if (main.runs > 1) checks.push('Main breaker ' + main.In + ' A: ' + main.runs + ' cables of 240 mm2 per phase in parallel are taken; a busbar trunking may be cheaper.');
        if (!earth.ok) checks.push('Earth electrode: 12 rods still give ' + earth.R + ' ohm in soil of ' + o.soilRho + ' ohm-m. Use a ring of buried tape or soil treatment, and measure on site.');
        if (motors.some(m => m.id === 'LIFT')) checks.push('Lift supply is sized for one 8-person lift. Confirm the motor rating and the number of lifts with the lift supplier.');
        for (const fl of des.floors) { const op = fl.rooms.filter(r => r.open); if (op.length) checks.push(fl.title + ': the walls of ' + op.map(r => r.name).slice(0, 5).join(', ') + ' do not close on the plan, so the points are set around the room name – move them.'); }
        checks.push('Soil resistivity (' + o.soilRho + ' ohm-m) and lightning ground-flash density (' + o.Ng + ' per km2 per year) are assumed. Measure the first, and take the second from the meteorological service.');
        if (dwelling) checks.push('Maximum demand follows ES-10 cl. 6.5: living area method with a 3.5 kW Injera Mitad and a 6 kW stove for every kitchen' + (apartments && units.length > 1 ? ', and the 100 / 65 / 40 / 25 / 10 % steps for ' + units.length + ' dwellings (one per floor with a kitchen)' : ' (one house: ' + Math.round(houseW) + ' W)') + '. Remove the Mitad or stove in the settings if the building has none.');
        return { boards, main, single, checks, motors, earth, lps, storeys, height, tot: boards.reduce((t, b) => { for (const [k2, v] of Object.entries(b.cnt)) t[k2] = (t[k2] || 0) + v * b.floors; return t; }, {}) };
    }

    // ══ 3. Sanitary ══════════════════════════════════════════════════════
    const FIX = {   // drainage units, water supply units (total, cold, hot), waste size (PVC), supply size
        WC: { n: 'Water closet', dfu: 3, w: 2.2, c: 2.2, h: 0, waste: 110 }, HB: { n: 'Hand wash basin', dfu: 1, w: 0.7, c: 0.5, h: 0.5, waste: 40 },
        SH: { n: 'Shower', dfu: 2, w: 1.4, c: 1.0, h: 1.0, waste: 50 }, BT: { n: 'Bath tub', dfu: 2, w: 1.4, c: 1.0, h: 1.0, waste: 50 },
        KS: { n: 'Kitchen sink', dfu: 2, w: 1.4, c: 1.0, h: 1.0, waste: 50 }, BD: { n: 'Bidet', dfu: 1, w: 1.0, c: 0.75, h: 0.75, waste: 40 },
        UR: { n: 'Urinal', dfu: 4, w: 2.0, c: 2.0, h: 0, waste: 50 }, FD: { n: 'Floor drain', dfu: 2, w: 0, c: 0, h: 0, waste: 75 }
    };
    const HUNTER = [[1, 3], [2, 5], [3, 6.5], [4, 8], [5, 9.4], [6, 10.7], [7, 11.8], [8, 12.8], [9, 13.7], [10, 14.6], [12, 16], [14, 17], [16, 18], [18, 18.8], [20, 19.6], [25, 21.5], [30, 23.3], [35, 24.9], [40, 26.3], [45, 27.7], [50, 29.1], [60, 32], [70, 35], [80, 38], [90, 41], [100, 43.5], [120, 48], [140, 52.5], [160, 57], [180, 61], [200, 65], [250, 75], [300, 85], [400, 105], [500, 124]];   // units → US gpm, flush tanks
    function flowLs(u) { if (u <= 0) return 0; if (u <= 1) return 3 * u * 0.0631; for (let i = 1; i < HUNTER.length; i++) if (u <= HUNTER[i][0]) { const [a, fa] = HUNTER[i - 1], [b, fb] = HUNTER[i]; return (fa + (fb - fa) * (u - a) / (b - a)) * 0.0631; } return 124 * 0.0631 * u / 500; }
    const PPR = [[20, 13.2], [25, 16.6], [32, 21.2], [40, 26.6], [50, 33.4], [63, 42], [75, 50], [90, 60], [110, 73.4]];   // PN 20: outside, inside mm
    function pprFor(q, vmax) { for (const [od, id] of PPR) { const v = q / 1000 / (Math.PI * (id / 1000) ** 2 / 4); if (v <= vmax) return { od, v: r2(v) }; } return { od: 110, v: 0 }; }
    const BRANCH = [[50, 6, 10, 24], [75, 20, 30, 60], [110, 160, 240, 500], [160, 620, 960, 1900], [200, 1400, 2200, 3600]];   // PVC Ø, branch, stack ≤ 3 storeys, taller stack
    const branchFor = u => (BRANCH.find(b => b[1] >= u) || BRANCH[4])[0];
    const stackFor = (u, storeys) => (BRANCH.find(b => b[storeys <= 3 ? 2 : 3] >= u) || BRANCH[4])[0];

    /** Sanitary fixtures already drawn on the plans – found with the take-off's own reader, so both count the same. */
    function existingFixtures(d) {
        const M = global.MepTakeoff || req('./mep-takeoff.js'), out = [];
        if (!M) return out;
        let r; try { r = M.analyse(d, { trade: 'sn', map: {} }); } catch (e) { return out; }
        // a fixture block placed directly on the plan is replaced by the standard symbol; one buried in a larger block is kept
        const top = new Set((d.entities || []).filter(e => e.type === 'INSERT').map(e => e.name));
        for (const sy of r.symbols || []) { const cat = M.catOf(r, sy); if (!FIX[cat] || cat === 'FD') continue; for (const it of sy.inst || []) if (!it.legendInst) out.push({ cat, x: it.x, y: it.y, name: sy.key, keep: !top.has(sy.key) }); }
        return out;
    }

    function sanitary(d, des, o) {
        const U = des.U, checks = [], found = existingFixtures(d);
        let beds = 0, area = 0;
        des.floors.forEach(fl => fl.rooms.forEach(r => { if (r.kind === 'bed') beds += fl.floors; area += r.area * fl.floors; }));
        const people = o.occupants > 0 ? o.occupants : Math.max(4, beds ? beds * 2 : Math.ceil(area / 15));
        const storeys = des.floors.reduce((s, f) => s + f.floors, 0);
        const levels = [], stacksAll = [], stat = { round: 0, stuck: 0 };
        // 1. wet rooms, the fixtures the plan already shows, and where a stack may stand
        des.floors.forEach((fl, fi) => {
            const pts = [], pipes = [], labels = [], fixtures = [];
            const wet = fl.rooms.filter(r => r.K.wet || r.kind === 'kitchen');
            for (const r of wet) {
                const have = found.filter(f => inPoly(f, r.poly));
                r.sn = { fx: [], need: [] };
                const want = r.ov.fixtures ? r.ov.fixtures.split(/[ ,]+/).filter(c => FIX[c]) : r.kind === 'bath' ? (r.area >= 5 ? ['WC', 'HB', 'BT'] : ['WC', 'HB', 'SH']) : r.kind === 'toilet' ? ['WC', 'HB'] : r.kind === 'kitchen' ? ['KS'] : r.kind === 'laundry' ? ['KS'] : [];
                r.sn.need = want;
                if (have.length && !r.ov.fixtures) {
                    for (const f of have) { f.used = true; r.sn.fx.push({ cat: f.cat, x: f.x, y: f.y, drawn: true, keep: f.keep, room: r }); } r.sn.fromArch = true;
                    // fixtures the room must have but whose block was not recognised on the plan are added
                    r.sn.need = want.filter(c => !have.some(f => f.cat === c || (c === 'SH' && f.cat === 'BT') || (c === 'BT' && f.cat === 'SH')));
                    if (r.sn.need.length) r.sn.added = r.sn.need.slice();
                }
            }
            // groups of wet rooms that share one stack
            const grp = wet.map((r, i) => i), find = i => grp[i] === i ? i : (grp[i] = find(grp[i]));
            for (let i = 0; i < wet.length; i++) for (let j = i + 1; j < wet.length; j++) { const a = wet[i].bb, b = wet[j].bb, gap = Math.max(a.minX - b.maxX, b.minX - a.maxX, a.minY - b.maxY, b.minY - a.maxY); if (gap < 1.0 * U) grp[find(i)] = find(j); }
            const clusters = {}; wet.forEach((r, i) => { (clusters[find(i)] = clusters[find(i)] || []).push(r); });
            const stacks = [];
            for (const rooms of Object.values(clusters)) {
                if (!rooms.some(r => r.sn.fx.length || r.sn.need.length)) continue;
                const drawn = rooms.flatMap(r => r.sn.fx), dwc = drawn.find(f => f.cat === 'WC');
                // a stack may stand in a corner of these rooms that is clear of doors, columns and the fixtures already drawn
                const valid = p => rooms.some(r => inPoly(p, r.poly)) && !rooms.some(r => r.doors.some(dd => dd.mid && dist(p, dd.mid) < (dd.w / 2 + 0.55) * U)) && !inCol(fl, p, 0.15 * U) && !drawn.some(f => dist(p, f) < 0.3 * U);
                const cands = [];
                for (const r of rooms) for (let i = 0; i < r.E.length; i++) {
                    const e1 = r.E[(i - 1 + r.E.length) % r.E.length], e2 = r.E[i], v = e2.a, p = { x: v.x + (e1.nx + e2.nx) * 0.2 * U, y: v.y + (e1.ny + e2.ny) * 0.2 * U };
                    if (!valid(p)) continue;
                    const ext = outsideEdge(fl, r, e1, U) || outsideEdge(fl, r, e2, U), shared = rooms.some(q => q !== r && q.E.some(e => ptSeg(v, e.a, e.b) < 0.45 * U));
                    const door = r.doors.find(dd => dd.mid), hasWC = r.sn.need.includes('WC') || r.sn.fx.some(f => f.cat === 'WC');
                    // beside the WC that is drawn; else far from the door of a room that has a WC, on an outside wall, on the wall two wet rooms share
                    const score = (dwc ? dist(p, dwc) / U : (door ? -Math.min(3, dist(p, door.mid) / U) * 0.5 : 0)) - (ext ? 1.2 : 0) - (shared ? 0.8 : 0) - (hasWC ? 1.0 : 0);
                    cands.push({ p, score, ext, rel: { x: (p.x - fl.org.x) / U, y: (p.y - fl.org.y) / U } });
                }
                cands.sort((a, b) => a.score - b.score);
                const c0 = centroid(rooms[0].poly);
                const best = cands[0] || { p: c0, score: 9, rel: { x: (c0.x - fl.org.x) / U, y: (c0.y - fl.org.y) / U }, loose: true };
                let st = stacksAll.find(q => q.members.some(m => m.cands.concat(m.loose ? [{ rel: m.rel0 }] : []).some(c => cands.concat(best.loose ? [best] : []).some(k => Math.hypot(c.rel.x - k.rel.x, c.rel.y - k.rel.y) < 0.6))));
                if (!st) { st = { id: 'S' + (stacksAll.length + 1), rel: best.rel, dfu: 0, wsfu: 0, wc: false, levels: 0, maxWC: 0, members: [] }; stacksAll.push(st); }
                const sk = { st, at: best.p, rooms, fx: [], dfu: 0, wsfu: 0, cands, valid, fl, loose: !!best.loose, rel0: best.rel };
                st.members.push(sk); stacks.push(sk);
            }
            levels.push({ fl, fi, wet, fixtures, stacks, pts, pipes, labels });
        });
        // 2. one vertical line for every stack: the corner that is free on the most floors, then the best one
        for (const st of stacksAll) {
            let pick = null, pk = -1, ps = Infinity;
            for (const m of st.members) for (const c of m.cands) {
                let n = 0, sum = 0;
                for (const o2 of st.members) { const p = { x: o2.fl.org.x + c.rel.x * U, y: o2.fl.org.y + c.rel.y * U }; if (o2.valid(p)) { n++; sum += o2.cands.reduce((t, q) => dist(q.p, p) / U < 0.5 ? Math.min(t, q.score) : t, 2); } else sum += 4; }
                if (n > pk || (n === pk && sum < ps)) { pk = n; ps = sum; pick = c; }
            }
            if (pick) { st.rel = pick.rel; st.ext = pick.ext; for (const m of st.members) { const p = { x: m.fl.org.x + pick.rel.x * U, y: m.fl.org.y + pick.rel.y * U }; if (m.valid(p)) m.at = p; else m.offset = true; } }
            const off = st.members.filter(m => m.offset || m.loose);
            if (off.length) checks.push('Stack ' + st.id + ': on ' + off.map(m => m.fl.title).join(', ') + ' the place used on the other floors is taken by a door, a column or a drawn fixture' + (off.some(m => m.fl.aligned === 'outline') ? ' (or the plan could not be lined up with the lowest plan)' : '') + ', so the stack is offset there. Check the plan or provide a duct.');
        }
        // 3. the fixtures of every wet room, side by side along the walls, starting beside the stack
        for (const lv of levels) {
            const fl = lv.fl;
            for (const s of lv.stacks) for (const r of s.rooms) {
                let need = r.sn.need, lay = wetLayout(r, need, U, r.sn.fx, s.at);
                if (!lay && need.includes('BT')) { need = need.map(c => c === 'BT' ? 'SH' : c); lay = wetLayout(r, need, U, r.sn.fx, s.at); if (lay) r.sn.swapped = true; }
                if (!lay) lay = wetLayout(r, need, U, r.sn.fx, null);
                if (lay) r.sn.fx.push(...lay);
                else { const used = r.sn.fx.slice(); wallSpots(Object.assign({}, r), need.length, U, used).forEach((p, i) => r.sn.fx.push({ cat: need[i], x: p.x + p.e.nx * 0.25 * U, y: p.y + p.e.ny * 0.25 * U, rot: p.rot, s: 0.7, room: r })); if (need.length) r.sn.tight = true; }
                if (r.K.wet) {      // floor drain in the open floor, away from the fixtures
                    let best = null, bd = -1; const bb = r.bb;
                    for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { const p = { x: bb.minX + (bb.maxX - bb.minX) * i / 6, y: bb.minY + (bb.maxY - bb.minY) * j / 6 }; if (!inPoly(p, r.poly)) continue; const dd = Math.min(...r.sn.fx.map(f => dist(p, f)), ...r.E.map(e => ptSeg(p, e.a, e.b) * 1.5), dist(p, s.at), 1e9); if (dd > bd) { bd = dd; best = p; } }
                    if (!best) best = inPoly(centroid(r.poly), r.poly) ? centroid(r.poly) : r.at;
                    r.sn.fx.push({ cat: 'FD', x: best.x, y: best.y, room: r });
                }
                if (r.K.heater && r.sn.fx.some(f => f.cat === 'SH' || f.cat === 'BT') && r.ov.heater !== 0) {      // heater on the wall above the WC, or beside the shower
                    const host = r.sn.fx.find(f => f.cat === 'WC' && f.wall) || r.sn.fx.find(f => f.wall), litres = r.sn.fx.some(f => f.cat === 'BT') ? 80 : 50;
                    if (host) r.sn.wh = { cat: 'WH', x: host.wall.x + host.e.nx * 0.14 * U, y: host.wall.y + host.e.ny * 0.14 * U, room: r, litres };
                    else { const p = wallSpots(r, 1, U, r.sn.fx.slice())[0]; r.sn.wh = { cat: 'WH', x: p.x + p.e.nx * 0.14 * U, y: p.y + p.e.ny * 0.14 * U, room: r, litres }; }
                }
                lv.fixtures.push(...r.sn.fx);
            }
            for (const s of lv.stacks) {
                s.fx = s.rooms.flatMap(r => r.sn.fx); const wc = s.fx.filter(f => f.cat === 'WC'), st = s.st;
                s.dfu = s.fx.reduce((t, f) => t + FIX[f.cat].dfu, 0); s.wsfu = s.fx.reduce((t, f) => t + FIX[f.cat].w, 0);
                st.dfu += s.dfu * fl.floors; st.wsfu += s.wsfu * fl.floors; st.levels += fl.floors; if (wc.length) st.wc = true; st.maxWC = Math.max(st.maxWC, wc.length);
            }
        }
        // sizes
        for (const st of stacksAll) {
            st.size = Math.max(st.wc ? 110 : 75, stackFor(st.dfu, storeys));
            st.single = storeys <= 5 && st.maxWC <= 2; st.vent = st.single ? 0 : Math.max(50, st.size >= 160 ? 110 : 75);
            st.q = flowLs(st.wsfu); st.riser = pprFor(st.q, o.vmax).od; st.v = pprFor(st.q, o.vmax).v;
            if (!st.single) checks.push('Stack ' + st.id + ': more than five floors or more than two WCs on a floor – a separate Ø' + st.vent + ' vent stack is drawn in the notes; detail it.');
        }
        // fixtures drawn on the plan outside every wet room: shown and counted, but not piped
        let orphans = 0;
        for (const f of found) if (!f.used) { const lv = levels.find(q => f.x >= q.fl.box.minX && f.x <= q.fl.box.maxX && f.y >= q.fl.box.minY && f.y <= q.fl.box.maxY); if (!lv) continue; lv.fixtures.push({ cat: f.cat, x: f.x, y: f.y }); if (!f.keep) lv.pts.push({ cat: f.cat, x: f.x, y: f.y, rot: 0 }); orphans++; }
        if (orphans) checks.push(orphans + ' fixture(s) are drawn outside the rooms read as toilet, bathroom or kitchen. They are counted but not connected: set the use of their room in the Rooms tab.');
        // pipes on every floor: one branch from the stack along the room, every fixture joins it square; round columns and doors
        for (const lv of levels) {
            const fl = lv.fl;
            const add = (sys, size, pts, main) => { let path = pts; if (blockedPath(fl, path, U)) path = safeRoute(fl, pts[0], pts[pts.length - 1], U, stat); const len = pathLen(path) / U; if (len > 0.05) lv.pipes.push({ sys, size, pts: path, len, main: !!main }); };
            for (const s of lv.stacks) {
                const st = s.st, A = s.at, cen = centroid(s.rooms[0].poly), dl = dist(A, cen) || 1;
                lv.pts.push({ cat: 'STACK', x: A.x, y: A.y, t: st.id + ' Ø' + st.size + ' / CW Ø' + st.riser, lab: { x: A.x + (A.x - cen.x) / dl * 0.55 * U, y: A.y + (A.y - cen.y) / dl * 0.55 * U } });
                const riser = { x: A.x + (cen.x > A.x ? 0.2 : -0.2) * U, y: A.y + (cen.y > A.y ? 0.2 : -0.2) * U };
                lv.pts.push({ cat: 'RISER', x: riser.x, y: riser.y });
                for (const f of s.fx) if (!f.keep) lv.pts.push({ cat: f.cat, x: f.x, y: f.y, rot: f.rot || 0, s: f.s });
                // the branch runs the way that keeps it clear, then the way that needs less pipe
                const score = hz => { const al = f => hz ? f.x - A.x : f.y - A.y, P = t => hz ? { x: A.x + t, y: A.y } : { x: A.x, y: A.y + t }; let bad = 0, len = 0; for (const sg of [-1, 1]) { const side = s.fx.filter(f => (al(f) >= 0 ? 1 : -1) === sg); if (!side.length) continue; const far = Math.max(...side.map(f => Math.abs(al(f)))) * sg; if (blockedSeg(fl, A, P(far), U)) bad += 3; for (const f of side) { if (blockedSeg(fl, f, P(al(f)), U)) bad++; len += dist(f, P(al(f))); } } return bad * 100 * U + len; };
                const horiz = score(true) <= score(false);
                const along = f => horiz ? f.x - A.x : f.y - A.y, at = (base, t) => horiz ? { x: base.x + t, y: base.y } : { x: base.x, y: base.y + t };
                for (const sign of [-1, 1]) {
                    const side = s.fx.filter(f => (along(f) >= 0 ? 1 : -1) === sign); if (!side.length) continue;
                    const far = Math.max(...side.map(f => Math.abs(along(f)))) * sign;
                    add('ww', Math.max(branchFor(side.reduce((t, f) => t + FIX[f.cat].dfu, 0)), ...side.map(f => FIX[f.cat].waste)), [A, at(A, far)], true);
                    for (const f of side) add('ww', FIX[f.cat].waste, [f, at(A, along(f))]);
                    const taps = side.filter(f => FIX[f.cat].w > 0); if (!taps.length) continue;
                    const farW = Math.max(...taps.map(f => Math.abs(along(f)))) * sign;
                    add('ws', Math.max(20, pprFor(flowLs(taps.reduce((t, f) => t + FIX[f.cat].w, 0)), o.vmax).od), [riser, at(riser, farW)], true);
                    for (const f of taps) { const j = at(riser, along(f)); add('ws', 20, [j, horiz ? { x: j.x, y: f.y } : { x: f.x, y: j.y }]); }
                    const g = at(riser, sign * 0.3 * U); lv.pts.push({ cat: 'GV', x: g.x, y: g.y, s: 0.8 });
                }
                // hot water from the heater of each room
                for (const r of s.rooms) if (r.sn.wh) {
                    const wh = r.sn.wh; lv.pts.push({ cat: 'WH', x: wh.x, y: wh.y, t: wh.litres + ' L', s: 0.55 });
                    add('ws', 20, safeRoute(fl, riser, wh, U, stat));
                    let p0 = wh; for (const f of nearestOrder(wh, r.sn.fx.filter(q => FIX[q.cat].h > 0))) { const tgt = { x: f.x - 0.08 * U, y: f.y - 0.08 * U }; add('hot', 20, safeRoute(fl, p0, tgt, U, stat)); p0 = tgt; }
                }
            }
            for (const r of lv.wet) { if (r.sn.swapped) checks.push(fl.title + ' – ' + r.name + ': a bath does not fit along the walls, a shower is drawn instead.'); if (r.sn.tight) checks.push(fl.title + ' – ' + r.name + ': the fixtures do not fit side by side along the free walls (' + r1(r.area) + ' m²). They are drawn smaller and need arranging by hand, or the room is too small for them.'); }
        }
        if (stat.round) checks.push(stat.round + ' pipe run(s) were taken round a column or a door opening.');
        if (stat.stuck) checks.push(stat.stuck + ' pipe run(s) could not be taken clear of a column or a door opening. Look for them on the plan and move the fixture or the stack.');
        // site drainage on the lowest plan: every stack leaves by the nearest outside wall to a manhole, the manholes run to the septic tank
        const g0 = levels[0], box = g0.fl.box, site = { mh: [], drain: [] };
        const totalDfu = stacksAll.reduce((t, st) => t + st.dfu, 0), drainSize = totalDfu > 180 ? 160 : 110;
        const gStacks = g0.stacks.length ? g0.stacks : (g0.fl.org ? stacksAll.filter(st => st.rel).map(st => ({ at: { x: g0.fl.org.x + st.rel.x * U, y: g0.fl.org.y + st.rel.y * U }, st })) : []);
        if (gStacks.length) {
            const off = 1.3 * U, tl = { x: box.minX - off, y: box.maxY + off }, tr = { x: box.maxX + off, y: box.maxY + off };
            const mhs = { L: [], T: [], R: [] };
            for (const sk of gStacks) {
                const dL = sk.at.x - box.minX, dR = box.maxX - sk.at.x, dT = box.maxY - sk.at.y, m = Math.min(dL, dR, dT);
                const side = m === dT ? 'T' : m === dL ? 'L' : 'R', p = side === 'T' ? { x: sk.at.x, y: tl.y } : side === 'L' ? { x: tl.x, y: sk.at.y } : { x: tr.x, y: sk.at.y };
                mhs[side].push({ x: p.x, y: p.y, sk });
                const path = safeRoute(g0.fl, sk.at, p, U, stat); g0.pipes.push({ sys: 'ww', size: Math.max(110, sk.st.size), pts: path, len: pathLen(path) / U, main: true });
            }
            mhs.L.sort((a, b) => a.y - b.y); mhs.T.sort((a, b) => a.x - b.x); mhs.R.sort((a, b) => a.y - b.y);
            const chain = mhs.L.slice(); if (mhs.L.length) chain.push({ x: tl.x, y: tl.y }); chain.push(...mhs.T);
            const needTR = mhs.R.length > 0 || mhs.L.length > 0;
            const run = list => { for (let i = 1; i < list.length; i++) { const a = list[i - 1], b = list[i], L = dist(a, b) / U; if (L < 0.2) continue; const n = Math.floor(L / 30); for (let q = 1; q <= n; q++) extra.push({ x: a.x + (b.x - a.x) * q / (n + 1), y: a.y + (b.y - a.y) * q / (n + 1) }); g0.pipes.push({ sys: 'ww', size: drainSize, pts: [a, b], len: L, main: true }); } };
            const extra = [];
            if (needTR) { run(chain.concat([{ x: tr.x, y: tr.y }])); run(mhs.R.concat([{ x: tr.x, y: tr.y }])); } else run(chain);
            const all = mhs.L.concat(mhs.L.length ? [tl] : [], mhs.T, mhs.R, needTR ? [tr] : [], extra);
            all.forEach((m, i) => site.mh.push({ x: m.x, y: m.y, t: 'MH' + (i + 1) }));
            const last = needTR ? tr : chain[chain.length - 1];
            site.septicAt = { x: last.x + 4 * U, y: last.y }; g0.pipes.push({ sys: 'ww', size: drainSize, pts: [last, site.septicAt], len: 4, main: true });
        }
        // tank, septic tank, rain water
        // from three storeys the mains cannot be relied on to reach the roof tank: ground reservoir, pump, smaller roof tank
        const day = people * o.perCapita, pumped = o.groundTank === 'yes' || (o.groundTank !== 'no' && storeys >= 3 && stacksAll.length > 0);
        const tank = Math.ceil(day * (pumped ? 0.33 : o.tankShare) / 500) * 500;
        let pump = null, reservoir = 0;
        if (pumped) {
            reservoir = Math.ceil(day * 0.67 / 1000) * 1000;
            const Q = tank / 3600, Ht = r1((storeys * o.storey + 3) * 1.2 + 5), raw = 9.81 * Q * Ht / 1000 / 0.5;       // fills the roof tank in one hour; 20 % friction, 5 m at the outlet, 50 % efficiency
            pump = { Q: r2(Q), H: Ht, raw: r2(raw), kW: [0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15].find(x => x >= raw) || 15, main: Math.max(25, pprFor(Q, o.vmax).od) };
            if (g0.stacks.length) site.resAt = { x: box.minX - 5.5 * U, y: box.maxY + 3.5 * U };
        }
        const soakA = r1(people * o.percolation * 0.25), soakL = Math.ceil(soakA / 0.6), nTr = Math.max(1, Math.ceil(soakL / 30));
        const soak = { area: soakA, Vp: o.percolation, width: 0.6, length: soakL, trenches: nTr, each: Math.ceil(soakL / nTr) };
        const sepV = Math.max(2, r1((1.0 * day * 1 + 0.15 * 365 * people) / 1000)), depth = 1.5, W = Math.max(0.9, r1(Math.sqrt(sepV / depth / 3)));
        const septic = { V: sepV, depth, W, L: r1(W * 3), people };
        const roof = Math.max(...des.floors.map(f => f.rooms.reduce((s, r) => s + r.area, 0))) * 1.15, nDP = Math.max(2, Math.ceil(roof / o.roofPerDP));
        const dp = []; const corners = [[box.minX, box.minY], [box.maxX, box.maxY], [box.maxX, box.minY], [box.minX, box.maxY]];
        levels.slice(0, 1).forEach(lv => { const b = lv.fl.box, cs = [[b.minX, b.minY], [b.maxX, b.maxY], [b.maxX, b.minY], [b.minX, b.maxY]]; for (let i = 0; i < nDP; i++) { const c = cs[i % 4], sx = c[0] === b.minX ? -1 : 1, sy = c[1] === b.minY ? -1 : 1, shift = Math.floor(i / 4) * 3 * U; lv.pts.push({ cat: 'DP', x: c[0] + sx * 0.3 * U - sx * shift, y: c[1] + sy * 0.3 * U, t: 'DP Ø110' }); } });
        // totals
        const tot = {}, pipeTot = {};
        for (const lv of levels) { for (const f of lv.fixtures) tot[f.cat] = (tot[f.cat] || 0) + lv.fl.floors; for (const r of lv.wet) if (r.sn.wh) tot.WH = (tot.WH || 0) + lv.fl.floors; for (const p of lv.pipes) { const k2 = p.sys + '|' + p.size; pipeTot[k2] = (pipeTot[k2] || 0) + p.len * (lv === g0 && p.pts.some(q => q.y < box.minY || q.y > box.maxY) ? 1 : lv.fl.floors); } }
        for (const st of stacksAll) { pipeTot['ww|' + st.size] = (pipeTot['ww|' + st.size] || 0) + st.levels * o.storey + 1.5; pipeTot['ws|' + st.riser] = (pipeTot['ws|' + st.riser] || 0) + st.levels * o.storey + 2; if (st.vent) pipeTot['vent|' + st.vent] = (pipeTot['vent|' + st.vent] || 0) + st.levels * o.storey + 1.5; }
        tot.MH = site.mh.length; tot.VC = stacksAll.length; tot.DP = nDP;
        for (const lv of levels) { const g = lv.pts.filter(p => p.cat === 'GV').length; if (g) tot.GV = (tot.GV || 0) + g * lv.fl.floors; for (const s of lv.stacks) s.st.top = lv; }
        for (const lv of levels) for (const r of lv.wet) if (r.sn.added) checks.push(lv.fl.title + ' – ' + r.name + ': ' + r.sn.added.map(c => FIX[c].n.toLowerCase()).join(' and ') + ' added, because none was recognised on the plan. Delete it if the plan already shows one.');
        if (levels.some(lv => lv.wet.some(r => r.sn.fromArch))) checks.push('Fixtures already drawn on the plans were used where they could be recognised by block name; check that every wet room shows the right fixtures.');
        if (!stacksAll.length) checks.push('No toilet, bathroom or kitchen was found on the plans, so nothing was designed. Check the room names.');
        checks.push('Soak-away: ' + soak.area + ' m2 of trench floor for a percolation value of ' + o.percolation + ' s/mm, which is assumed. Do the percolation test (ES-9 Annex F) and enter the result in Settings; above 140 s/mm the ground is unsuitable.');
        if (pump) checks.push('Pump duty ' + pump.Q + ' l/s at ' + pump.H + ' m is taken from the building height. Check the suction conditions and choose the pump from the supplier\'s curve.');
        return { levels, stacks: stacksAll, site, people, day, tank, septic, pump, reservoir, soak, storeys, replaced: new Set(found.filter(f => !f.keep).map(f => f.name)), roof: r1(roof), nDP, drainSize, tot, pipeTot, checks, mainSupply: pprFor(flowLs(stacksAll.reduce((s, st) => s + st.wsfu, 0)), o.vmax) };
    }

    // ══ 4. The whole design ══════════════════════════════════════════════
    function design(d, opts) {
        const o = Object.assign({}, DEF, opts || {});
        const des = readPlans(d, o);
        if (!(o.storey > 0)) o.storey = des.arch.opts.storey || 3;
        des.opts = o;
        findColumns(d, des);
        des.sn = sanitary(d, des, o);
        des.el = electrical(des, o);
        des.vent = ventilation(des, o);
        return des;
    }

    // ══ 4b. Mechanical ventilation (CES 163:2015, ES-11) ══════════════════
    const ACH = { toilet: 10, bath: 10, laundry: 10, kitchen: 10, classroom: 8, office: 6, shop: 6, garage: 6, corridor: 4, stair: 4, store: 4 };
    const FAN_SIZES = [[100, 95], [125, 180], [150, 290], [200, 500], [250, 900], [315, 1500]];      // nominal mm, free-air m3/h of ordinary axial wall fans
    /**
     * Rooms with no window to outside air get mechanical ventilation at the air changes of ES-11 Table 2.1
     * (volume on at most 2.5 m of ceiling height). Toilets and bathrooms exhaust straight to outside (cl. 2.4).
     */
    function ventilation(des, o) {
        const fans = [], checks = [];
        des.floors.forEach(fl => fl.rooms.forEach(r => {
            const rate = ACH[r.kind]; if (!rate || r.open) return;
            const windows = (r.windows || []).length, wetRoom = r.kind === 'toilet' || r.kind === 'bath';
            if (windows && !(r.ov && r.ov.fan)) return;
            if (!wetRoom && r.kind !== 'kitchen' && r.kind !== 'laundry' && !(r.ov && r.ov.fan)) {
                if (r.kind !== 'corridor' && r.kind !== 'stair' && r.kind !== 'store') checks.push(fl.title + ' – ' + r.name + ': no window was found. A ' + KIND[r.kind].n.toLowerCase() + ' without natural ventilation needs ' + rate + ' air changes an hour by fan (ES-11 Table 2.1).');
                return;
            }
            const ach = r.kind === 'toilet' || r.kind === 'bath' ? o.ventACH : rate, Q = ach * r.area * Math.min(o.storey - 0.2, o.ventH);
            const size = FAN_SIZES.find(f => f[1] >= Q) || FAN_SIZES[FAN_SIZES.length - 1], n = Math.ceil(Q / size[1]);
            fans.push({ floor: fl.title, floors: fl.floors, room: r.name, kind: r.kind, area: r2(r.area), ach, Q: Math.round(Q), dia: size[0], n, W: size[0] <= 125 ? 20 : size[0] <= 200 ? 40 : 90, at: r.at, id: r.id, fi: des.floors.indexOf(fl) });
        }));
        if (fans.some(f => f.kind === 'kitchen')) checks.push('Kitchen fans are sized at 10 air changes (domestic kitchens are not listed in ES-11 Table 2.1). A commercial kitchen needs 20 – 60 air changes and a hood by ES-11 cl. 2.3.');
        if (fans.length) checks.push('Exhaust fans discharge straight to outside, at least 5 m from any fresh-air intake; make-up air comes through a door louvre or undercut (ES-11 cl. 2.4, 5.2.2).');
        const total = fans.reduce((t, f) => t + f.n * f.floors, 0);
        return { fans, checks, total, Q: fans.reduce((t, f) => t + f.Q * f.floors, 0) };
    }

    // ══ 5. Drawing ═══════════════════════════════════════════════════════
    const SYM = {
        // name → entities in metres (L = line, C = circle, A = arc, P = closed outline, T = text)
        'EL-LIGHT-CEILING': [['C', 0, 0, .15], ['L', -.106, -.106, .106, .106], ['L', -.106, .106, .106, -.106]],
        'EL-FLUORESCENT-LED-BATTEN': [['L', -.6, 0, .6, 0], ['L', -.6, -.08, -.6, .08], ['L', .6, -.08, .6, .08]],
        'EL-WALL-LIGHT': [['A', 0, 0, .14, 0, 180], ['L', -.14, 0, .14, 0], ['L', -.08, .03, .08, .11], ['L', .08, .03, -.08, .11]],
        'EL-SWITCH-1G': [['C', 0, 0, .05], ['L', .035, .035, .2, .2], ['L', .2, .2, .26, .14]],
        'EL-SWITCH-2GANG': [['C', 0, 0, .05], ['L', .035, .035, .2, .2], ['L', .2, .2, .26, .14], ['L', .15, .15, .21, .09]],
        'EL-SWITCH-TWO-WAY': [['C', 0, 0, .05], ['L', .035, .035, .2, .2], ['L', .2, .2, .26, .14], ['L', -.035, -.035, -.2, -.2], ['L', -.2, -.2, -.26, -.14]],
        'EL-SOCKET-16A': [['A', 0, .02, .12, 0, 180], ['L', -.12, .02, .12, .02], ['L', 0, .14, 0, .24]],
        'EL-WATER-HEATER-20A': [['A', 0, .02, .12, 0, 180], ['L', -.12, .02, .12, .02], ['L', 0, .14, 0, .24], ['T', -.09, .28, .09, 'WH']],
        'EL-COOKER-20A': [['P', -.14, 0, .14, 0, .14, .24, -.14, .24], ['T', -.05, .07, .1, 'C']],
        'EL-TV-OUTLET': [['P', -.13, 0, .13, 0, .13, .2, -.13, .2], ['T', -.09, .05, .09, 'TV']],
        'EL-DATA-OUTLET': [['P', -.13, 0, .13, 0, 0, .22]],
        'EL-EXHAUST-FAN': [['P', -.15, -.15, .15, -.15, .15, .15, -.15, .15], ['C', 0, 0, .12], ['L', -.085, -.085, .085, .085], ['L', -.085, .085, .085, -.085], ['C', 0, 0, .025]],
        'EL-DISTRIBUTION-BOARD': [['P', -.3, 0, .3, 0, .3, .2, -.3, .2], ['L', -.3, 0, .3, .2], ['L', -.3, .1, 0, .2]],
        'SN-WC': [['P', -.2, .3, .2, .3, .2, .48, -.2, .48], ['P', -.17, .3, -.2, .1, -.14, -.12, 0, -.2, .14, -.12, .2, .1, .17, .3]],
        'SN-HAND-WASH-BASIN': [['P', -.25, 0, .25, 0, .25, .2, .15, .36, -.15, .36, -.25, .2], ['C', 0, .16, .025]],
        'SN-SHOWER': [['P', -.4, -.4, .4, -.4, .4, .4, -.4, .4], ['L', -.4, -.4, .4, .4], ['L', -.4, .4, .4, -.4], ['C', 0, 0, .05]],
        'SN-BATH-TUB': [['P', -.35, -.8, .35, -.8, .35, .8, -.35, .8], ['P', -.28, -.72, .28, -.72, .28, .6, -.28, .6], ['C', 0, .7, .03]],
        'SN-KITCHEN-SINK': [['P', -.4, -.25, .4, -.25, .4, .25, -.4, .25], ['P', -.33, -.18, .0, -.18, .0, .18, -.33, .18], ['C', -.165, 0, .03]],
        'SN-BIDET': [['P', -.17, .28, -.2, .08, -.12, -.12, 0, -.18, .12, -.12, .2, .08, .17, .28]],
        'SN-URINAL': [['P', -.18, 0, .18, 0, .14, .28, -.14, .28]],
        'SN-FLOOR-DRAIN': [['C', 0, 0, .09], ['L', -.064, -.064, .064, .064], ['L', -.064, .064, .064, -.064]],
        'SN-GATE-VALVE': [['P', -.12, -.07, -.12, .07, .12, -.07, .12, .07]],
        'SN-WATER-HEATER': [['C', 0, 0, .2], ['T', -.13, -.06, .12, 'WH']],
        'SN-MANHOLE': [['P', -.4, -.4, .4, -.4, .4, .4, -.4, .4], ['C', 0, 0, .28]],
        'SN-VENT-CAP': [['C', 0, 0, .09], ['L', -.14, 0, .14, 0]],
        'SN-DOWN-PIPE': [['C', 0, 0, .06], ['C', 0, 0, .1]]
    };
    const EL_BLOCK = { L_CEIL: 'EL-LIGHT-CEILING', L_FLUO: 'EL-FLUORESCENT-LED-BATTEN', L_WALL: 'EL-WALL-LIGHT', SW_1: 'EL-SWITCH-1G', SW_2: 'EL-SWITCH-2GANG', SW_2W: 'EL-SWITCH-TWO-WAY', SO_1: 'EL-SOCKET-16A', TV: 'EL-TV-OUTLET', DATA: 'EL-DATA-OUTLET', DB: 'EL-DISTRIBUTION-BOARD' };
    const EL_TEXT = { 'EL-LIGHT-CEILING': 'CEILING LIGHT POINT, LED', 'EL-FLUORESCENT-LED-BATTEN': 'LED BATTEN / FLUORESCENT FITTING', 'EL-WALL-LIGHT': 'WALL BRACKET LIGHT', 'EL-SWITCH-1G': 'SINGLE SWITCH (ONE GANG)', 'EL-SWITCH-2GANG': 'DOUBLE SWITCH (TWO GANG)', 'EL-SWITCH-TWO-WAY': 'TWO-WAY SWITCH', 'EL-SOCKET-16A': 'SOCKET OUTLET 16 A', 'EL-WATER-HEATER-20A': '20 A OUTLET FOR WATER HEATER', 'EL-COOKER-20A': 'COOKER CONTROL UNIT 20 A', 'EL-TV-OUTLET': 'TV OUTLET', 'EL-DATA-OUTLET': 'TELEPHONE / DATA OUTLET RJ-45', 'EL-DISTRIBUTION-BOARD': 'DISTRIBUTION BOARD', 'EL-EXHAUST-FAN': 'EXHAUST FAN TO OUTSIDE (ES-11)' };
    const SN_BLOCK = { WC: 'SN-WC', HB: 'SN-HAND-WASH-BASIN', SH: 'SN-SHOWER', BT: 'SN-BATH-TUB', KS: 'SN-KITCHEN-SINK', BD: 'SN-BIDET', UR: 'SN-URINAL', FD: 'SN-FLOOR-DRAIN', GV: 'SN-GATE-VALVE', WH: 'SN-WATER-HEATER', MH: 'SN-MANHOLE', VC: 'SN-VENT-CAP', DP: 'SN-DOWN-PIPE' };
    const SN_TEXT = { 'SN-WC': 'WATER CLOSET (WC)', 'SN-HAND-WASH-BASIN': 'HAND WASH BASIN', 'SN-SHOWER': 'SHOWER TRAY', 'SN-BATH-TUB': 'BATH TUB', 'SN-KITCHEN-SINK': 'KITCHEN SINK', 'SN-FLOOR-DRAIN': 'FLOOR DRAIN', 'SN-GATE-VALVE': 'GATE VALVE', 'SN-WATER-HEATER': 'ELECTRIC WATER HEATER', 'SN-MANHOLE': 'MANHOLE 60 x 60 cm', 'SN-VENT-CAP': 'VENT CAP ON ROOF', 'SN-DOWN-PIPE': 'RAIN WATER DOWN PIPE' };
    const LAYERS = {
        el: { 'E-LIGHT': '#FFFF00', 'E-POWER': '#00BFFF', 'E-TV-DATA': '#FFBF00', 'E-BOARD': '#FF0000', 'E-LIGHT-LINE': '#FF0000', 'E-POWER-LINE': '#00FFFF', 'E-TEXT': '#00FFFF', 'E-TABLE': '#9AA0A6', 'E-EARTH': '#7BD389', 'E-LPS': '#C792EA' },
        sn: { 'SN-FIXTURE': '#FFFFFF', 'SN-COLD-WATER': '#00FFFF', 'SN-HOT-WATER': '#FF0000', 'SN-WASTE-WATER': '#0000FF', 'SN-VENT': '#00FF00', 'SN-RAIN-WATER': '#FF8000', 'SN-TEXT': '#00FF00', 'SN-TABLE': '#9AA0A6' }
    };
    // line types of the pipe runs, as on the office's sanitary sheets
    const LAYER_LT = { 'SN-COLD-WATER': 'DASHDOT', 'SN-HOT-WATER': 'DIVIDE', 'SN-VENT': 'HIDDEN', 'SN-RAIN-WATER': 'CENTER', 'E-POWER-LINE': 'HIDDEN', 'E-LPS': 'DASHED' };
    const SYS_LAYER = { ws: 'SN-COLD-WATER', hot: 'SN-HOT-WATER', ww: 'SN-WASTE-WATER', vent: 'SN-VENT', rain: 'SN-RAIN-WATER' };

    const VIEW_WORD = /(^|[^A-Za-z])(PLAN|LAYOUT|DIAGRAM|SCHEDULE|LEGENDS?|DETAILS?|SECTIONS?|ELEVATIONS?|ISOMETRIC|SCHEMATIC|NOTES?)([^A-Za-z]|$)/i;
    function draw(d, des, trade) {
        const C = Core(), U = des.U, GREY = '#6B7280';
        let n = 0; const id = t => 'gen_' + t + '_' + (n++).toString(36);
        const out = { header: Object.assign({}, d.header, { view: undefined, fcGenerated: trade, fcUnits: des.arch && des.arch.units && /^(mm|cm|m|in|ft)$/.test(des.arch.units.name) ? des.arch.units.name : undefined }), layers: {}, linetypes: d.linetypes || {}, styles: d.styles || {}, blocks: {}, entities: [], layouts: [] };
        // the plans as a grey background
        const boxes = des.floors.map(f => { const mx = (f.box.maxX - f.box.minX) * 0.12, my = (f.box.maxY - f.box.minY) * 0.12; return { minX: f.box.minX - mx, maxX: f.box.maxX + mx, minY: f.box.minY - my * 1.6, maxY: f.box.maxY + my }; });
        const inside = (x, y) => boxes.some(b => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY);
        const ref = e => e.type === 'LINE' ? [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2] : (e.type === 'CIRCLE' || e.type === 'ARC' || e.type === 'ELLIPSE') ? [e.cx, e.cy] : (e.points && e.points.length) ? [e.points[0].x, e.points[0].y] : (e.controlPoints && e.controlPoints.length) ? [e.controlPoints[0].x, e.controlPoints[0].y] : (e.x !== undefined ? [e.x, e.y] : null);
        const titles = new Set(des.floors.map(f => f.titleSrc && f.titleSrc.ent).filter(Boolean));
        const usedBlocks = new Set();
        const insertTouches = (e, m, depth) => {
            const blk = (d.blocks || {})[e.name], M = C.M; if (!blk || depth > 3) return false;
            let t = M.translate(e.x || 0, e.y || 0); t = M.mul(t, M.rotate((e.rotation || 0) * Math.PI / 180)); t = M.mul(t, M.scale(e.sx === undefined ? 1 : e.sx, e.sy === undefined ? 1 : e.sy)); t = M.mul(t, M.translate(-(blk.baseX || 0), -(blk.baseY || 0)));
            const mm = m ? M.mul(m, t) : t;
            for (const ch of blk.entities || []) {
                if (ch.type === 'INSERT') { if (insertTouches(ch, mm, depth + 1)) return true; continue; }
                const q = ref(ch); if (!q || !isFinite(q[0])) continue;
                const w = M.apply(mm, q[0], q[1]); if (inside(w.x, w.y)) return true;
            }
            return false;
        };
        const MT = global.MepTakeoff || req('./mep-takeoff.js');
        for (const e of d.entities) {
            // lamps and sockets drawn as furniture on the plans would be counted with the designed points
            if (trade === 'el' && e.type === 'INSERT' && MT && /lamp|light|socket|switch|chandel|\bfan\b|\btv\b|television/i.test(e.name || '')) continue;
            if (trade === 'sn' && e.type === 'INSERT' && des.sn.replaced.has(e.name) && (((d.blocks || {})[e.name] || {}).entities || []).length <= 80) continue;      // a fixture block, not the block of a whole plan
            // other view titles and marks on the plans (SECTION A-A, DETAIL 3, a second PLAN title) would take symbols away from their plan in the take-off
            if ((e.type === 'TEXT' || e.type === 'MTEXT') && VIEW_WORD.test(e.text || '')) continue;
            if ((e.space && e.space !== 'model') || (titles.has(e) && e.type !== 'INSERT') || /^(HATCH|WIPEOUT|VIEWPORT|DIMENSION|LEADER|IMAGE|SOLID)$/.test(e.type)) continue;      // a title inside the block of a whole plan does not take the plan away
            // a plan drawn as one block has its insertion point anywhere: it belongs if any of its lines lies on a plan
            const p = ref(e); if (!p || !isFinite(p[0]) || !(inside(p[0], p[1]) || (e.type === 'INSERT' && insertTouches(e, null, 0)))) continue;
            const c = JSON.parse(JSON.stringify(e)); c.color = GREY; c.lineweight = 0.09; out.entities.push(c);
            if (c.type === 'INSERT') usedBlocks.add(c.name);
            if (!out.layers[c.layer || '0']) out.layers[c.layer || '0'] = Object.assign({}, (d.layers || {})[c.layer] || { name: c.layer || '0', visible: true }, { color: GREY, frozen: false, visible: true });
        }
        const addBlock = name => { const b = (d.blocks || {})[name]; if (!b || out.blocks[name]) return; const c = JSON.parse(JSON.stringify(b)); out.blocks[name] = c; for (const e of c.entities || []) { e.color = GREY; if (!out.layers[e.layer || '0']) out.layers[e.layer || '0'] = { name: e.layer || '0', color: GREY, visible: true, frozen: false, locked: false, linetype: 'Continuous' }; if (e.type === 'INSERT') addBlock(e.name); } };
        usedBlocks.forEach(addBlock);
        if (!out.layers['0']) out.layers['0'] = { name: '0', color: '#FFFFFF', visible: true, frozen: false, locked: false, linetype: 'Continuous' };
        for (const [name, color] of Object.entries(LAYERS[trade])) out.layers[name] = { name, color, visible: true, frozen: false, locked: false, linetype: LAYER_LT[name] || 'Continuous', lineweight: /LINE|WATER|VENT/.test(name) ? 0.3 : 0.2, plot: true };
        // symbols
        const prim = (q, layer) => q[0] === 'L' ? { type: 'LINE', x1: q[1], y1: q[2], x2: q[3], y2: q[4] } : q[0] === 'C' ? { type: 'CIRCLE', cx: q[1], cy: q[2], r: q[3] } : q[0] === 'A' ? { type: 'ARC', cx: q[1], cy: q[2], r: q[3], startAngle: q[4], endAngle: q[5] } : q[0] === 'T' ? { type: 'TEXT', x: q[1], y: q[2], height: q[3], text: q[4], rotation: 0, halign: 0, valign: 0, widthFactor: 1 } : { type: 'LWPOLYLINE', isClosed: true, points: (() => { const a = []; for (let i = 1; i < q.length; i += 2) a.push({ x: q[i], y: q[i + 1] }); return a; })() };
        const block = name => { if (out.blocks[name]) return; out.blocks[name] = { name, baseX: 0, baseY: 0, flags: 0, layer: '0', entities: SYM[name].map(q => Object.assign(prim(q), { id: id('b'), layer: '0', color: null, linetype: null })) }; };
        const E = out.entities;
        const ins = (name, layer, x, y, rot, s) => { block(name); E.push({ id: id('ins'), type: 'INSERT', layer, color: null, linetype: null, name, x, y, sx: (s || 1) * U, sy: (s || 1) * U, rotation: rot || 0, cols: 1, rows: 1, colSpacing: 0, rowSpacing: 0, attribs: [] }); };
        const text = (t, layer, x, y, h, rot) => E.push({ id: id('t'), type: 'TEXT', layer, color: null, linetype: null, x, y, height: h * U, rotation: rot || 0, widthFactor: 1, halign: 0, valign: 0, text: String(t) });
        const pline = (pts, layer, closed) => E.push({ id: id('pl'), type: 'LWPOLYLINE', layer, color: null, linetype: null, points: pts.map(p => (p.b ? { x: p.x, y: p.y, b: p.b } : { x: p.x, y: p.y })), isClosed: !!closed });
        const circle = (x, y, r, layer) => E.push({ id: id('c'), type: 'CIRCLE', layer, color: null, linetype: null, cx: x, cy: y, r: r * U });
        const TL = trade === 'el' ? 'E-TEXT' : 'SN-TEXT', TB = trade === 'el' ? 'E-TABLE' : 'SN-TABLE';
        /** Table at (x, y = top), column widths in metres → returns its height in drawing units. */
        const table = (x, y, widths, rows, th) => {
            const rh = th * 2.1 * U, W = widths.reduce((s, w) => s + w, 0) * U, H = rh * rows.length;
            for (let i = 0; i <= rows.length; i++) pline([{ x, y: y - i * rh }, { x: x + W, y: y - i * rh }], TB);
            let cx = x; pline([{ x, y }, { x, y: y - H }], TB);
            widths.forEach((w, ci) => { rows.forEach((r, ri) => { if (r[ci] !== undefined && r[ci] !== '') text(r[ci], TL, cx + th * 0.5 * U, y - (ri + 1) * rh + th * 0.55 * U, th); }); cx += w * U; pline([{ x: cx, y }, { x: cx, y: y - H }], TB); });
            return H;
        };
        // plan titles
        const word = trade === 'el' ? 'ELECTRICAL INSTALLATION PLAN' : 'WATER SUPPLY AND WASTE WATER INSTALLATION PLAN';
        des.floors.forEach(f => {
            // "FLOOR PLAN & ELEVATIONS", "FURNITURE LAYOUT PLAN": words that would make the take-off skip the plan are dropped
            const ts = f.titleSrc, base = String(f.title).replace(/\s*(sc|scale|s\.c)\.?\s*[:.]?\s*1\s*[:.]\s*\d+.*$/i, '').replace(/\s*(&|AND|,)\s*(ELEVATIONS?|SECTIONS?|DETAILS?|SCHEDULES?)\b/gi, '').replace(/\b(FURNITURE|CEILING|ELEVATIONS?|SECTIONS?|DETAILS?|SITE|LOCATION|KEY)\b\s*/gi, '').replace(/\s+/g, ' ').trim() || 'FLOOR PLAN';
            let t = /\bPLAN\b/i.test(base) ? base.replace(/\bPLAN\b/i, word) : base + ' ' + word; const h = ts ? ts.h / U : 0.35;
            if (f.floors > 1 && !/\(\s*[xX×]\s*\d+\s*\)/.test(t)) t += ' (X' + f.floors + ')';      // typical floor: the take-off multiplies by this
            // centred where the architectural title was, so that every symbol still belongs to its own plan
            const hh = Math.max(0.25, Math.min(0.45, h)), cx = (f.box.minX + f.box.maxX) / 2;
            text(t.toUpperCase(), TL, cx - 0.55 * hh * U * t.length / 2, ts ? ts.y : f.box.minY - 2 * U, hh);
        });
        const right = Math.max(...des.floors.map(f => f.box.maxX)) + 9 * U, top = Math.max(...des.floors.map(f => f.box.maxY));
        let y = top; const th = 0.2;
        const heading = t => { text(t, TL, right, y, 0.3); y -= 0.75 * U; };
        const legend = (names, texts, layerOf) => { heading('LEGEND'); for (const nm of names) { ins(nm, layerOf(nm), right + 0.45 * U, y, 0, /BATH-TUB|SHOWER|WC|SINK|MANHOLE/.test(nm) ? 0.45 : 1); text(texts[nm] || nm, TL, right + 1.3 * U, y - 0.4 * th * U, th); y -= 0.85 * U; } y -= 0.6 * U; };
        const notes = (title, list) => { heading(title); list.forEach((t, i) => { const words = (i + 1 + '. ' + t).split(' '); let line = ''; for (const w of words) { if ((line + ' ' + w).length > 78) { text(line, TL, right, y, th); y -= 0.42 * U; line = '   ' + w; } else line = line ? line + ' ' + w : w; } if (line) { text(line, TL, right, y, th); y -= 0.42 * U; } }); y -= 0.6 * U; };

        if (trade === 'el') {
            const el = des.el, usedNames = new Set();
            const layerOf = nm => /LIGHT|FLUOR/.test(nm) ? 'E-LIGHT' : /TV|DATA/.test(nm) ? 'E-TV-DATA' : /BOARD/.test(nm) ? 'E-BOARD' : /SWITCH/.test(nm) ? 'E-LIGHT' : 'E-POWER';
            for (const b of el.boards) {
                for (const p of b.pts) { const nm = p.cat === 'SO_20' ? (p.use === 'cooker' ? 'EL-COOKER-20A' : 'EL-WATER-HEATER-20A') : EL_BLOCK[p.cat]; usedNames.add(nm); ins(nm, layerOf(nm), p.x, p.y, p.rot); }
                for (const w of b.wires) pline(w.pts, w.layer);
                // circuit tags: half way along the first run, and moved down a line where one would sit on another (they all leave the board together)
                { const placed = []; for (const t of b.tags) { const w = 0.16 * 0.62 * t.t.length * U, hh = 0.26 * U; let x = (t.a.x + t.b.x) / 2 + 0.1 * U, y = (t.a.y + t.b.y) / 2 + 0.1 * U, k = 0; while (k++ < 12 && placed.some(q => Math.abs(q.x - x) < w && Math.abs(q.y - y) < hh)) y -= hh; placed.push({ x, y }); text(t.t, TL, x, y, 0.16); } }
                text(b.name, TL, b.dbPt.x + 0.35 * U, b.dbPt.y + 0.3 * U, 0.2);
            }
            // exhaust fans of rooms without a window (ES-11 Table 2.1), beside the room name
            for (const f of (des.vent || {}).fans || []) if (f.at) { usedNames.add('EL-EXHAUST-FAN'); ins('EL-EXHAUST-FAN', 'E-POWER', f.at.x + 0.45 * U, f.at.y - 0.45 * U, 0); text('EF Ø' + f.dia + ' ' + f.Q + ' m3/h', TL, f.at.x + 0.65 * U, f.at.y - 0.5 * U, 0.12); }
            legend(Object.keys(EL_TEXT).filter(nm => usedNames.has(nm)), EL_TEXT, layerOf);
            heading('ABBREVIATIONS'); for (const a of ['MDB    MAIN DISTRIBUTION BOARD', 'SDB    SUB DISTRIBUTION BOARD', 'MCB    MINIATURE CIRCUIT BREAKER', 'MCCB   MOULDED CASE CIRCUIT BREAKER', 'RCD    RESIDUAL CURRENT DEVICE, 30 mA', 'TPN    THREE POLE AND NEUTRAL', 'DP     DOUBLE POLE', 'PE     PROTECTIVE EARTH CONDUCTOR', 'A.F.F.L   ABOVE FINISHED FLOOR LEVEL', 'L/S/H/C   LIGHTING / SOCKET / HEATER / COOKER CIRCUIT']) { const m = /^(.+?)\s{2,}(.+)$/.exec(a); if (m) { text(m[1], TL, right, y, th); text(m[2], TL, right + 2.2 * U, y, th); } else text(a, TL, right, y, th); y -= 0.42 * U; } y -= 0.6 * U;
            for (const b of el.boards) {
                heading('LOAD SCHEDULE ' + b.name + ' – ' + String(b.floor).replace(/\s*(sc|scale)\.?\s*1.*$/i, '').replace(/\s*PLAN\b.*$/i, '') + (b.floors > 1 ? ' (x' + b.floors + ')' : ''));
                const rows = [['CCT', 'SERVES', 'LOAD W', 'I (A)', 'MCB', 'CABLE mm2', 'RUN m', 'DROP %', 'RCD']].concat(b.circuits.map(c => [c.id, c.desc.toUpperCase().slice(0, 44), Math.round(c.W), r1(c.Ib), c.In + ' A', (c.type === 'light' ? '2x' : '3x') + c.mm2, Math.round(c.len), c.vd, c.rcd ? '30 mA' : '-']));
                rows.push(['', 'CONNECTED ' + r1(b.connectedW / 1000) + ' kW, DEMAND ' + r1(b.demandA) + ' A', '', '', b.In + ' A', b.feeder.cores + 'x' + b.feeder.mm2, Math.round(b.feeder.len), b.feeder.vd, '']);
                y -= table(right, y, [1.0, 9.2, 1.7, 1.4, 1.5, 2.1, 1.4, 1.6, 1.5], rows, th) + 1.0 * U;
            }
            // earth electrode outside the building, by the ground-floor board
            const b0 = el.boards[0], gb = des.floors[0].box, pit = { x: gb.minX - 2 * U, y: b0.dbPt.y };
            pline([b0.dbPt, { x: pit.x, y: b0.dbPt.y }], 'E-EARTH');
            for (let i = 0; i < Math.min(3, el.earth.n); i++) { const py = pit.y - i * 3 * U; circle(pit.x, py, 0.18, 'E-EARTH'); pline([{ x: pit.x - 0.3 * U, y: py - 0.3 * U }, { x: pit.x + 0.3 * U, y: py - 0.3 * U }], 'E-EARTH'); if (i) pline([{ x: pit.x, y: py + 3 * U }, { x: pit.x, y: py }], 'E-EARTH'); }
            text('EARTH PIT: ' + el.earth.n + ' ROD' + (el.earth.n > 1 ? 'S' : '') + ' 16 x 2400, ' + el.earth.conductor + ' mm2 Cu', TL, pit.x - 5.5 * U, pit.y + 0.5 * U, 0.16);
            // lightning protection on the top plan
            if (el.lps.need) {
                const tb = des.floors[des.floors.length - 1].box, a = { x: tb.minX + 0.3 * U, y: tb.minY + 0.3 * U }, c = { x: tb.maxX - 0.3 * U, y: tb.maxY - 0.3 * U }, m = el.lps.mesh * U;
                pline([a, { x: c.x, y: a.y }, c, { x: a.x, y: c.y }], 'E-LPS', true);
                for (let x = a.x + m; x < c.x - m * 0.3; x += m) pline([{ x, y: a.y }, { x, y: c.y }], 'E-LPS');
                for (let yy = a.y + m; yy < c.y - m * 0.3; yy += m) pline([{ x: a.x, y: yy }, { x: c.x, y: yy }], 'E-LPS');
                const W = c.x - a.x, H = c.y - a.y, per = 2 * (W + H);
                for (let i = 0; i < el.lps.down; i++) { let t = per * i / el.lps.down, p; if (t < W) p = { x: a.x + t, y: a.y }; else if (t < W + H) p = { x: c.x, y: a.y + t - W }; else if (t < 2 * W + H) p = { x: c.x - (t - W - H), y: c.y }; else p = { x: a.x, y: c.y - (t - 2 * W - H) }; circle(p.x, p.y, 0.15, 'E-LPS'); pline([{ x: p.x - 0.15 * U, y: p.y - 0.15 * U }, { x: p.x + 0.15 * U, y: p.y + 0.15 * U }], 'E-LPS'); }
                text('ROOF: LIGHTNING PROTECTION CLASS ' + el.lps.cls + ', ' + el.lps.mesh + ' m MESH, ' + el.lps.down + ' DOWN CONDUCTORS', TL, a.x, c.y + 0.4 * U, 0.16);
            }
            // single line diagram
            heading('SINGLE LINE DIAGRAM');
            {
                const m = el.main, ways = el.single
                    ? el.boards[0].circuits.map(q => ({ n: q.id, a: q.In + ' A', c: q.mm2 + ' mm2', d: q.type === 'light' ? q.n + ' LIGHTS' : q.type === 'socket' ? q.n + ' SOCKETS' : q.desc.toUpperCase() }))
                    : el.boards.map(b => ({ n: b.name + (b.floors > 1 ? ' x' + b.floors : ''), a: b.In + ' A ' + (b.phase === 3 ? 'TP' : 'SP'), c: b.feeder.cores + 'x' + b.feeder.mm2 + ' mm2', d: r1(b.demandA) + ' A, ' + b.circuits.length + ' CCT' })).concat(el.motors.map(q => ({ n: q.id, a: q.In + ' A ' + (q.three ? 'TP' : 'SP'), c: (q.three ? '4x' : '3x') + q.mm2 + ' mm2', d: q.kW + ' kW MOTOR' })));
                const step = 3.6 * U, x0 = right + 1.2 * U, brk = (x, yy) => { pline([{ x: x - 0.12 * U, y: yy - 0.12 * U }, { x: x + 0.12 * U, y: yy + 0.12 * U }], TB); pline([{ x: x - 0.12 * U, y: yy + 0.12 * U }, { x: x + 0.12 * U, y: yy - 0.12 * U }], TB); };
                const box = (x, yy, w, h) => pline([{ x: x - w / 2 * U, y: yy }, { x: x + w / 2 * U, y: yy }, { x: x + w / 2 * U, y: yy - h * U }, { x: x - w / 2 * U, y: yy - h * U }], TB, true);
                let yy = y;
                text((m.transformer ? m.transformer + ' kVA TRANSFORMER 15/0.4 kV' : 'UTILITY SUPPLY ' + (m.three ? '380/230 V 3-PHASE' : '230 V 1-PHASE')) + ', 50 Hz', TL, x0 + 0.5 * U, yy - 0.3 * U, th);
                if (m.transformer) { circle(x0, yy - 0.35 * U, 0.3, TB); circle(x0, yy - 0.75 * U, 0.3, TB); yy -= 1.05 * U; }
                pline([{ x: x0, y: yy }, { x: x0, y: yy - 0.8 * U }], TB); yy -= 0.8 * U;
                box(x0, yy, 0.9, 0.6); text('kWh', TL, x0 - 0.3 * U, yy - 0.42 * U, 0.16); text('ENERGY METER', TL, x0 + 0.7 * U, yy - 0.42 * U, th); yy -= 0.6 * U;
                pline([{ x: x0, y: yy }, { x: x0, y: yy - 1.6 * U }], TB); brk(x0, yy - 0.7 * U);
                text('MAIN ' + m.In + ' A ' + m.device + (m.three ? ' TPN' : ' DP') + ', ' + (m.runs > 1 ? m.runs + ' x ' : '') + (m.three ? '4x' : '2x') + m.cable + ' mm2 Cu + ' + el.earth.pe + ' mm2 PE', TL, x0 + 0.5 * U, yy - 0.8 * U, th);
                if (m.kvar) text('CAPACITOR BANK ' + m.kvar + ' kvar, AUTOMATIC', TL, x0 + 0.5 * U, yy - 1.25 * U, th);
                yy -= 1.6 * U;
                const xe = x0 + Math.max(0, ways.length - 1) * step;
                pline([{ x: x0 - 0.6 * U, y: yy }, { x: xe + 0.6 * U, y: yy }], TB); pline([{ x: x0 - 0.6 * U, y: yy - 0.06 * U }, { x: xe + 0.6 * U, y: yy - 0.06 * U }], TB);
                text((el.single ? el.boards[0].name : 'MDB') + ' BUSBAR, DEMAND ' + r1(m.lineA) + ' A' + (m.three ? ' PER PHASE' : ''), TL, xe + 0.9 * U, yy - 0.1 * U, th);
                ways.forEach((w, i) => { const x = x0 + i * step; pline([{ x, y: yy - 0.06 * U }, { x, y: yy - 2.4 * U }], TB); brk(x, yy - 0.7 * U); text(w.a, TL, x + 0.25 * U, yy - 0.8 * U, 0.16); text(w.c, TL, x + 0.25 * U, yy - 1.6 * U, 0.16); box(x, yy - 2.4 * U, 2.8, 0.7); text(w.n, TL, x - 1.25 * U, yy - 2.9 * U, 0.18); text(w.d, TL, x - 1.25 * U, yy - 3.5 * U, 0.14); });
                pline([{ x: x0 - 0.6 * U, y: yy }, { x: x0 - 1.4 * U, y: yy }, { x: x0 - 1.4 * U, y: yy - 1.2 * U }], 'E-EARTH'); for (let i = 0; i < 3; i++) pline([{ x: x0 - (1.7 - i * 0.1) * U, y: yy - (1.2 + i * 0.12) * U }, { x: x0 - (1.1 + i * 0.1) * U, y: yy - (1.2 + i * 0.12) * U }], 'E-EARTH');
                text('EARTH ' + el.earth.R + ' ohm', TL, x0 - 2.6 * U, yy - 1.9 * U, 0.14);
                y = yy - 4.6 * U;
            }
            notes('DESIGN NOTES', [
                'Supply ' + (el.main.three ? '3-phase 380/230 V' : 'single-phase 230 V') + ', 50 Hz. Maximum demand ' + r1(el.main.lineA) + ' A' + (el.main.three ? ' per phase' : '') + ' (' + el.main.kW + ' kVA). Main breaker ' + el.main.In + ' A ' + el.main.device + ', incoming cable ' + (el.main.runs > 1 ? el.main.runs + ' x ' : '') + (el.main.three ? '4x' : '2x') + el.main.cable + ' mm2 copper + earth.' + (el.main.transformer ? ' Transformer ' + el.main.transformer + ' kVA, capacitor bank ' + el.main.kvar + ' kvar.' : ''),
                ...el.motors.map(q => q.desc + ': ' + q.kW + ' kW, ' + r1(q.I) + ' A, ' + q.In + ' A breaker (motor duty), ' + (q.three ? '4x' : '3x') + q.mm2 + ' mm2 cable, with isolator beside the motor.'),
                'All wiring PVC insulated copper conductors in PVC conduit concealed in walls and slabs. Lighting circuits 1.5 mm2, socket circuits 2.5 mm2 unless the schedule shows more.',
                'Socket circuits, lighting circuits of dwellings and all circuits in bathrooms are protected by 30 mA residual current devices (IEC 60364-4-41 cl. 411.3.3 and 411.3.4, IEC 60364-7-701).',
                'All heights are above finished floor level (A.F.F.L): switches 1.3 m, sockets 0.3 m, kitchen worktop sockets 1.1 m, water heater outlets 1.8 m, distribution boards 1.6 m to centre.',
                'No socket or switch inside bathroom zones 0, 1 and 2 (IEC 60364-7-701); bathroom switches are outside the door.',
                'Earthing: ' + el.earth.n + ' copper-clad steel rod(s) 16 mm x 3.0 m at least 3 m apart give about ' + el.earth.R + ' ohm in soil of ' + el.earth.rho + ' ohm-m (target ' + el.earth.target + ' ohm; measure on site). Earthing conductor ' + el.earth.conductor + ' mm2 Cu, main bonding ' + el.earth.bond + ' mm2 to water pipes and structural steel (ES-10 Table 7.1, cl. 7.5.4).',
                'Every exposed metal part and every socket earth terminal is connected to the main earthing terminal by the protective conductor run with each circuit.',
                el.lps.need ? 'Lightning protection (ES-10 cl. 7.16-7.18): expected ' + el.lps.Nd + ' strikes a year against a tolerable ' + el.lps.Nc + '. Roof conductors 50 mm2 Cu or 8 mm round in a ' + el.lps.mesh + ' m mesh, ' + el.lps.down + ' down conductors (one per ' + el.lps.spacing + ' m of perimeter), each with a test joint and its own earth rod, all bonded to the main earthing terminal.' : 'Lightning protection: expected ' + el.lps.Nd + ' strikes a year is below the tolerable ' + el.lps.Nc + ', so no protection system is required (IEC 62305-2).',
                'Breakers: breaking capacity ' + el.main.kA + ' kA at the main board and ' + el.main.boardKA + ' kA in the floor boards (IEC 60898-1 / IEC 60947-2); every circuit satisfies Ib <= In <= Iz (IEC 60364-4-43).',
                'Protective devices discriminate: every board breaker is larger than its largest outgoing breaker, and the main breaker larger than every board breaker, so that a fault opens only the device nearest to it (IEC 60364-5-53 cl. 536).',
                'Conduits are concealed; in slabs they lie in the middle third of the depth and are not larger than a quarter of the slab thickness. No chase is cut across a column or a beam.',
                'Conductor colours (ES-10 Table 4.2): phases red / yellow / blue, neutral black, earth green-and-yellow. Voltage drop within 4 % (cl. 4.5.4).',
                'Designed to CES 162:2015 (ES-10) Electric work, with IEC 60364 where ES-10 is silent. Generated draft: to be checked and signed by a licensed electrical engineer before use.'
            ]);
        } else {
            const sn = des.sn, usedNames = new Set();
            for (const lv of sn.levels) {
                for (const p of lv.pts) {
                    if (p.cat === 'STACK') { circle(p.x, p.y, 0.06, 'SN-FIXTURE'); circle(p.x, p.y, 0.1, 'SN-FIXTURE'); const q = p.lab || p; pline([p, q], TB); text(p.t, TL, q.x + (q.x >= p.x ? 0.05 : -0.14 * p.t.length) * U, q.y + (q.y >= p.y ? 0.05 : -0.2) * U, 0.14); }
                    else if (p.cat === 'RISER') circle(p.x, p.y, 0.05, 'SN-FIXTURE');
                    else if (p.cat === 'TAG') text(p.t, TL, p.x, p.y, 0.16);
                    else { const nm = SN_BLOCK[p.cat]; usedNames.add(nm); ins(nm, /DOWN/.test(nm) ? 'SN-RAIN-WATER' : 'SN-FIXTURE', p.x, p.y, p.rot || 0, p.s); if (p.t) text(p.t, TL, p.x + 0.14 * U, p.y + 0.1 * U, p.cat === 'WH' ? 0.1 : 0.16); }
                }
                const sized = [];
                for (const p of lv.pipes) {
                    const pl = SYS_LAYER[p.sys] + '-D' + p.size;      // the size is part of the layer name: the take-off reads it from there
                    if (!out.layers[pl]) out.layers[pl] = Object.assign({}, out.layers[SYS_LAYER[p.sys]], { name: pl });
                    pline(p.pts, pl);
                    // the size is written on the longest piece, centred on the line so that it reads with this pipe and no other
                    let bi = 0, bl = 0; for (let i = 1; i < p.pts.length; i++) { const L = dist(p.pts[i - 1], p.pts[i]); if (L > bl) { bl = L; bi = i; } }
                    if (p.main && bl > 0.6 * U) { const a = p.pts[bi - 1], b = p.pts[bi], t = 'Ø' + p.size, h = 0.11, w = 0.5 * U, hh = 0.2 * U; let x = (a.x + b.x) / 2 - h * 0.3 * t.length / 2 * U, y = (a.y + b.y) / 2 - h / 2 * U, k = 0; const hit = () => sized.find(q => Math.abs(q.x - x) < w && Math.abs(q.y - y) < hh), same = hit(); if (!(same && same.t === t)) { while (k++ < 8 && hit()) y -= hh; sized.push({ x, y, t }); text(t, TL, x, y, h); } }      // a size written once where two pipes of it run together, and clear of the sizes beside it
                }
            }
            const g0 = sn.levels[0];
            for (const m of sn.site.mh) { usedNames.add('SN-MANHOLE'); ins('SN-MANHOLE', 'SN-FIXTURE', m.x, m.y, 0, 0.75); text(m.t, TL, m.x + 0.4 * U, m.y + 0.4 * U, 0.18); }
            if (sn.site.septicAt) { const s = sn.site.septicAt, L = sn.septic.L * U, W = sn.septic.W * U; pline([{ x: s.x, y: s.y - W / 2 }, { x: s.x + L, y: s.y - W / 2 }, { x: s.x + L, y: s.y + W / 2 }, { x: s.x, y: s.y + W / 2 }], 'SN-TABLE', true); pline([{ x: s.x + L * 2 / 3, y: s.y - W / 2 }, { x: s.x + L * 2 / 3, y: s.y + W / 2 }], 'SN-TABLE'); text('S.T. ' + sn.septic.L + ' x ' + sn.septic.W + ' x ' + sn.septic.depth + ' m (' + sn.septic.V + ' m3)', TL, s.x, s.y - W / 2 - 0.45 * U, 0.18); }
            for (const lv of sn.levels) for (const s of lv.stacks) if (s.st.top === lv) { usedNames.add('SN-VENT-CAP'); ins('SN-VENT-CAP', 'SN-VENT', s.at.x - 0.3 * U, s.at.y + 0.3 * U, 0); }
            legend(Object.keys(SN_TEXT).filter(nm => usedNames.has(nm)), SN_TEXT, nm => /DOWN/.test(nm) ? 'SN-RAIN-WATER' : /VENT/.test(nm) ? 'SN-VENT' : 'SN-FIXTURE');
            heading('PIPE LINES'); for (const [sys, nm] of [['ws', 'COLD WATER SUPPLY, PPR PN 20'], ['hot', 'HOT WATER SUPPLY, PPR PN 20'], ['ww', 'SOIL AND WASTE WATER, uPVC']]) { pline([{ x: right, y }, { x: right + 1.0 * U, y }], 'SN-TABLE'); E[E.length - 1].color = LAYERS.sn[SYS_LAYER[sys]]; text(nm, TL, right + 1.3 * U, y - 0.08 * U, th); y -= 0.55 * U; } y -= 0.6 * U;
            heading('ABBREVIATIONS'); for (const a of ['S.T.   SEPTIC TANK', 'MH     MANHOLE', 'T/MH   TO MANHOLE', 'VC     VENT CAP', 'VP     VENT PIPE', 'FD     FLOOR DRAIN', 'GV     GATE VALVE', 'F/A    FROM ABOVE', 'T/B    TO BELOW']) { const m = /^(.+?)\s{2,}(.+)$/.exec(a); if (m) { text(m[1], TL, right, y, th); text(m[2], TL, right + 2.2 * U, y, th); } else text(a, TL, right, y, th); y -= 0.42 * U; } y -= 0.6 * U;
            if (sn.site.septicAt) {      // soak-away trenches after the septic tank
                const s0 = sn.site.septicAt, x1 = s0.x + (sn.septic.L + 1.5) * U, len = Math.min(30, sn.soak.each) * U;
                pline([{ x: s0.x + sn.septic.L * U, y: s0.y }, { x: x1, y: s0.y }], 'SN-TABLE');
                pline([{ x: x1, y: s0.y }, { x: x1, y: s0.y + (sn.soak.trenches - 1) * 2.6 * U }], 'SN-TABLE');
                for (let i = 0; i < sn.soak.trenches; i++) { const ty = s0.y + i * 2.6 * U; pline([{ x: x1, y: ty - 0.3 * U }, { x: x1 + len, y: ty - 0.3 * U }, { x: x1 + len, y: ty + 0.3 * U }, { x: x1, y: ty + 0.3 * U }], 'SN-TABLE', true); }
                text('SOAK-AWAY: ' + sn.soak.trenches + ' TRENCH' + (sn.soak.trenches > 1 ? 'ES' : '') + ' 0.6 x ' + sn.soak.each + ' m (' + sn.soak.area + ' m2)', TL, x1, s0.y - 0.9 * U, 0.18);
            }
            if (sn.pump && sn.site.resAt) {      // ground reservoir, pump and rising main
                const q = sn.site.resAt, side = Math.max(1.5, Math.sqrt(sn.reservoir / 1000 / 2)) * U, s1 = sn.levels[0].stacks[0];
                pline([{ x: q.x - side, y: q.y }, { x: q.x, y: q.y }, { x: q.x, y: q.y + side }, { x: q.x - side, y: q.y + side }], 'SN-TABLE', true);
                text('GROUND RESERVOIR ' + sn.reservoir + ' L', TL, q.x - side, q.y + side + 0.3 * U, 0.18);
                const pp = { x: q.x + 0.9 * U, y: q.y + side / 2 }; circle(pp.x, pp.y, 0.3, 'SN-TABLE'); text('P', TL, pp.x - 0.1 * U, pp.y - 0.12 * U, 0.24);
                text('PUMP ' + sn.pump.Q + ' l/s, ' + sn.pump.H + ' m, ' + sn.pump.kW + ' kW (1 DUTY + 1 STANDBY)', TL, q.x - side, q.y - 0.6 * U, 0.18);
                const rl = 'SN-COLD-WATER-D' + sn.pump.main; if (!out.layers[rl]) out.layers[rl] = Object.assign({}, out.layers['SN-COLD-WATER'], { name: rl });
                pline([{ x: q.x, y: pp.y }, pp], rl); if (s1) pline([pp, { x: s1.at.x + 0.25 * U, y: pp.y }, { x: s1.at.x + 0.25 * U, y: s1.at.y + 0.25 * U }], rl);
            }
            // riser diagram, one line for every storey
            heading('RISER DIAGRAM (NOT TO SCALE)');
            // seven stacks to a diagram, so that a building with many stacks still fits its sheet at the scale of the others
            for (let c0 = 0; c0 < sn.stacks.length; c0 += 7)
            { const part = sn.stacks.slice(c0, c0 + 7);
                const lv = []; sn.levels.forEach(q => { for (let i = 0; i < q.fl.floors; i++) lv.push(q); });
                const fh = 2.4 * U, colW = 7.5 * U, x0 = right + 6.5 * U, xe = x0 + part.length * colW, yRoof = y - 2.2 * U, yBase = yRoof - lv.length * fh;
                const cw = LAYERS.sn['SN-COLD-WATER'], ww = LAYERS.sn['SN-WASTE-WATER'], vt = LAYERS.sn['SN-VENT'];
                const col = (pts, c) => { pline(pts, TB); E[E.length - 1].color = c; };
                lv.forEach((q, i) => { const yy = yBase + i * fh; pline([{ x: right, y: yy }, { x: xe, y: yy }], TB); text(String(q.fl.title).replace(/\s*(sc|scale)\.?\s*1.*$/i, '').replace(/\s*PLAN\b.*$/i, '').toUpperCase().slice(0, 26), TL, right, yy + 0.2 * U, 0.16); });
                pline([{ x: right, y: yRoof }, { x: xe, y: yRoof }], TB); text('ROOF', TL, right, yRoof + 0.2 * U, 0.16);
                pline([{ x: right + 3 * U, y: yRoof + 0.5 * U }, { x: right + 5 * U, y: yRoof + 0.5 * U }, { x: right + 5 * U, y: yRoof + 1.7 * U }, { x: right + 3 * U, y: yRoof + 1.7 * U }], TB, true); text('TANK ' + sn.tank + ' L', TL, right + 3.1 * U, yRoof + 1.0 * U, 0.16);
                part.forEach((st, si) => {
                    const x = x0 + si * colW + 4.2 * U, first = lv.findIndex(q => q.stacks.some(k => k.st === st)), last = lv.length - 1 - lv.slice().reverse().findIndex(q => q.stacks.some(k => k.st === st));
                    col([{ x, y: yBase - 0.8 * U }, { x, y: yBase + (last + 1) * fh }], ww); col([{ x, y: yBase + (last + 1) * fh }, { x, y: yRoof + 1.5 * U }], vt);
                    text(st.id + ' Ø' + st.size, TL, x + 0.15 * U, yBase - 0.7 * U, 0.16); text('VC', TL, x - 0.2 * U, yRoof + 1.6 * U, 0.16); if (st.vent) text('VENT Ø' + st.vent, TL, x + 0.15 * U, yRoof + 0.9 * U, 0.14);
                    const xr = x + 1.0 * U; col([{ x: right + 5 * U, y: yRoof + 0.8 * U }, { x: xr, y: yRoof + 0.8 * U }, { x: xr, y: yBase + first * fh + 0.9 * U }], cw); text('CW Ø' + st.riser, TL, xr + 0.15 * U, yRoof + 0.2 * U - fh * 0.3, 0.14);
                    lv.forEach((q, i) => { const k = q.stacks.find(z => z.st === st); if (!k) return; const yy = yBase + i * fh, cnt = {}; for (const f of k.fx) cnt[f.cat] = (cnt[f.cat] || 0) + 1;
                        col([{ x, y: yy + 0.45 * U }, { x: x - 2.2 * U, y: yy + 0.6 * U }], ww); col([{ x: xr, y: yy + 1.0 * U }, { x: x - 2.2 * U, y: yy + 1.0 * U }], cw);
                        text(Object.entries(cnt).map(([c, n]) => (n > 1 ? n : '') + c).join(' '), TL, x - 4.1 * U, yy + 1.3 * U, 0.14); });
                });
                y = yBase - 2.0 * U;
            }
            heading('STACK AND RISER SCHEDULE');
            y -= table(right, y, [1.2, 2.4, 2.2, 2.4, 2.4, 2.6, 4.4], [['STACK', 'DRAIN UNITS', 'SOIL STACK', 'VENT', 'SUPPLY UNITS', 'FLOW l/s', 'COLD WATER RISER']].concat(sn.stacks.map(s => [s.id, Math.round(s.dfu), 'Ø' + s.size, s.vent ? 'Ø' + s.vent : 'STACK VENT', r1(s.wsfu), r2(s.q), 'Ø' + s.riser + ' PPR (' + s.v + ' m/s)'])), th) + 1.0 * U;
            notes('DESIGN NOTES', [
                'Design population ' + sn.people + ' persons at ' + des.opts.perCapita + ' l per person per day = ' + Math.round(sn.day) + ' l/day (ES-9:2015 Table 4-4).',
                (sn.pump ? 'Storage: ground reservoir ' + sn.reservoir + ' litres (67 % of one day) and roof tank ' + sn.tank + ' litres (33 %), ES-9 cl. 4.4.5. Transfer pumps, one duty and one standby: ' + sn.pump.Q + ' l/s at ' + sn.pump.H + ' m head, ' + sn.pump.kW + ' kW, rising main Ø' + sn.pump.main + ' PPR, started and stopped by float switches in both tanks.' : 'Roof tank ' + sn.tank + ' litres (' + Math.round(des.opts.tankShare * 100) + ' % of one day, ES-9 cl. 4.4.5), filled from the mains.') + ' Incoming service pipe Ø' + Math.max(25, sn.mainSupply.od) + ' PPR.',
                'Cold and hot water in PPR PN 20 pipes sized from fixture units, velocity not above ' + des.opts.vmax + ' m/s; at least 5 m head at every outlet (ES-9 cl. 4.11).',
                'Soil, waste and vent pipes in uPVC: WC Ø110, floor drain Ø75, shower / bath / sink Ø50, basin Ø40. Horizontal branches laid at 2 % fall.',
                'Soil stacks continue full size as stack vents to 1.5 m above the roof and end in a vent cap (ES-9 cl. 5.8.3.4).',
                'Building drain Ø' + sn.drainSize + ' uPVC at 1 in 57 or steeper to manholes 60 x 60 cm, at most 30 m apart (ES-9 Table 5-31, cl. 6.7).',
                'Septic tank ' + sn.septic.V + ' m3 liquid volume: ' + sn.septic.L + ' x ' + sn.septic.W + ' m, ' + sn.septic.depth + ' m water depth, two chambers (ES-9 cl. 6.8.2). Soak-away: ' + sn.soak.area + ' m2 of trench floor in ' + sn.soak.trenches + ' trench(es) 0.6 m wide x ' + sn.soak.each + ' m, 2 m apart, for an assumed percolation value of ' + sn.soak.Vp + ' s/mm (ES-9 cl. 6.8.4) - test the ground before building.',
                'Rain water: ' + sn.nDP + ' down pipes Ø110 for a roof of about ' + Math.round(sn.roof) + ' m2.',
                'Pipes pass through walls and slabs in sleeves one size larger, sealed with a fire-stopping sealant; through a footing or a ground beam only in a sleeve cast in at the position the structural drawings allow.',
                'Water pipes are pressure tested at 1.5 times the working pressure for one hour, and drains water tested, before they are covered.',
                'Generated draft: positions and sizes must be checked by a licensed sanitary engineer against ES-9 before use.'
            ]);
        }
        return out;
    }

    // ══ 6. Calculation workbook ══════════════════════════════════════════
    function report(des, info) {
        const XW = global.XlsxWriter || req('./xlsx-writer.js'), wb = new XW(), el = des.el, sn = des.sn;
        const b = wb.sheet('DESIGN BASIS', [10, 26, 70, 46, 16]);
        b.row([(info && info.project) || 'Project']); b.row(['Electrical and sanitary design – calculation sheets (draft for checking by a licensed engineer)']); b.row([]);
        b.row(['Trade', 'Subject', 'Rule used', 'Source', 'Status'], 'head');
        for (const r of BASIS) b.row([r.trade === 'el' ? 'Electrical' : 'Sanitary', r.topic, r.rule, r.src, r.status === 'code' ? 'Read from the code' : r.status === 'assumed' ? 'Assumed – change in settings' : 'General practice – verify']);
        const rm = wb.sheet('ROOMS', [30, 26, 16, 10, 10, 10, 10, 10, 10, 10, 22]);
        rm.row(['Floor', 'Room', 'Used as', 'Area m2', 'Lux wanted', 'Lights', 'Lux got', 'Sockets', 'TV', 'Data', 'Sanitary fixtures'], 'head');
        des.floors.forEach(f => f.rooms.forEach(r => { const p = el.boards.find(q => q.floor === f.title).pts.filter(q => q.room === r.id); rm.row([f.title, r.name, r.K.n, r2(r.area), r.el.lux, r.el.lights.length, r.el.luxGot, r.el.sockets.length, p.filter(q => q.cat === 'TV').length, p.filter(q => q.cat === 'DATA').length, r.sn ? r.sn.fx.map(q => q.cat).join(' ') + (r.sn.wh ? ' WH' : '') : '']); }));
        const cs = wb.sheet('EL CIRCUITS', [12, 8, 46, 10, 10, 10, 12, 10, 10, 10, 10]);
        cs.row(['Board', 'Circuit', 'Serves', 'Points', 'Load W', 'I b (A)', 'Breaker A', 'Cable mm2', 'I z (A)', 'Run m', 'Drop %'], 'head');
        for (const bd of el.boards) { for (const c of bd.circuits) cs.row([bd.name, c.id, c.desc, c.n, Math.round(c.W), r2(c.Ib), c.In, c.mm2, c.Iz, r1(c.len), c.vd]); cs.row([bd.name, '', 'Board total: connected ' + r1(bd.connectedW / 1000) + ' kW, demand after diversity', '', Math.round(bd.connectedW), r2(bd.demandA), bd.In, bd.feeder.mm2, '', bd.feeder.len, bd.feeder.vd], 'tot'); }
        for (const q of el.motors) cs.row(['MDB', q.id, q.desc, 1, Math.round(q.kW * 1000), r2(q.I), q.In, q.mm2, '', '', '']);
        cs.row([]); cs.row(['MAIN', '', (el.main.three ? 'Three-phase 380/230 V' : 'Single-phase 230 V') + ' supply, maximum demand', '', Math.round(el.main.demandA * 230), r2(el.main.demandA), el.main.In, el.main.cable], 'tot');
        const ex = wb.sheet('EL EARTH AND LIGHTNING', [34, 22, 70]);
        ex.row(['Item', 'Value', 'How'], 'head');
        ex.row(['Main breaker', el.main.In + ' A ' + el.main.device, 'per phase ' + r1(el.main.perPhase) + ' A × 1.1, not below the largest outgoing breaker']);
        ex.row(['Incoming cable', (el.main.runs > 1 ? el.main.runs + ' × ' : '') + el.main.cable + ' mm² Cu', 'rating not below the breaker; parallel 240 mm² above the table']);
        if (el.main.transformer) { ex.row(['Transformer', el.main.transformer + ' kVA', 'demand ' + el.main.kW + ' kVA ÷ 0.8 loading']); ex.row(['Capacitor bank', el.main.kvar + ' kvar', 'from 0.8 to 0.95 power factor']); }
        ex.row(['Soil resistivity', el.earth.rho + ' Ω·m', 'assumed – measure']); ex.row(['One rod Ø16 × 3.0 m', el.earth.rod1 + ' Ω', 'R = ρ/(2πL) × (ln(8L/d) − 1)']);
        ex.row(['Rods', el.earth.n, 'at least 5 m apart, combined ' + el.earth.R + ' Ω against a target of ' + el.earth.target + ' Ω']);
        ex.row(['Protective conductor', el.earth.pe + ' mm²', 'IEC 60364-5-54 Table 54.2']); ex.row(['Earthing conductor', el.earth.conductor + ' mm² Cu', 'buried, at least 16 mm²']); ex.row(['Main bonding', el.earth.bond + ' mm² Cu', 'half the protective conductor, 6 to 25 mm²']);
        ex.row([]); ex.row(['Building L × W × H', el.lps.L + ' × ' + el.lps.W + ' × ' + el.lps.H + ' m', 'top plan and storeys']); ex.row(['Collection area', el.lps.Ad + ' m²', 'L·W + 6H(L+W) + 9πH²']);
        ex.row(['Strikes per year', el.lps.Nd, 'Ng ' + des.opts.Ng + ' × area × 0.5']); ex.row(['Tolerable', el.lps.Nc, 'ordinary building']);
        ex.row(['Lightning protection', el.lps.need ? 'Class ' + el.lps.cls : 'Not required', el.lps.need ? 'efficiency ' + el.lps.E + '; mesh ' + el.lps.mesh + ' m, ' + el.lps.down + ' down conductors at ' + el.lps.spacing + ' m, rolling sphere ' + el.lps.sphere + ' m' : 'expected strikes below the tolerable number']);
        const ss = wb.sheet('SN PIPES', [12, 14, 14, 14, 14, 14, 14, 14]);
        ss.row(['Stack', 'Floors served', 'Drainage units', 'Soil stack Ø', 'Vent', 'Supply units', 'Flow l/s', 'Riser Ø PPR'], 'head');
        for (const s of sn.stacks) ss.row([s.id, s.levels, Math.round(s.dfu), s.size, s.vent ? s.vent : 'stack vent', r1(s.wsfu), r2(s.q), s.riser]);
        ss.row([]); ss.row(['Pipe', 'Ø mm', 'Length m'], 'head');
        for (const [k2, v] of Object.entries(sn.pipeTot).sort()) { const [sys, size] = k2.split('|'); ss.row([{ ws: 'Cold water PPR', hot: 'Hot water PPR', ww: 'Soil / waste uPVC', vent: 'Vent uPVC' }[sys], +size, r1(v)]); }
        ss.row([]); ss.row(['Water demand', sn.people + ' persons × ' + des.opts.perCapita + ' l', Math.round(sn.day) + ' l/day']); ss.row(['Roof tank', Math.round(des.opts.tankShare * 100) + ' % of a day', sn.tank + ' l']);
        ss.row(['Septic tank', sn.septic.V + ' m3', sn.septic.L + ' × ' + sn.septic.W + ' × ' + sn.septic.depth + ' m']); if (sn.pump) { ss.row(['Ground reservoir', '67 % of a day', sn.reservoir + ' l']); ss.row(['Transfer pump', sn.pump.Q + ' l/s at ' + sn.pump.H + ' m', sn.pump.kW + ' kW (calculated ' + sn.pump.raw + ' kW), rising main Ø' + sn.pump.main]); }
        ss.row(['Soak-away', sn.soak.area + ' m² at ' + sn.soak.Vp + ' s/mm', sn.soak.trenches + ' trench(es) 0.6 × ' + sn.soak.each + ' m']);
        ss.row(['Rain water', Math.round(sn.roof) + ' m2 roof', sn.nDP + ' down pipes Ø110']);
        const ck = wb.sheet('CHECKS', [110]); ck.row(['To check'], 'head'); for (const t of el.checks.concat(sn.checks, (des.vent || {}).checks || [])) ck.row([t]);
        if (des.vent && des.vent.fans.length) { const vs = wb.sheet('VENTILATION', [26, 26, 12, 12, 14, 12, 10]); vs.row(['Mechanical ventilation – CES 163:2015 (ES-11) Table 2.1'], 'head'); vs.row(['Floor', 'Room', 'Area m²', 'Air changes', 'Flow m³/h', 'Fan Ø mm', 'No'], 'head'); for (const f of des.vent.fans) vs.row([f.floor, f.room, f.area, f.ach, f.Q, f.dia, f.n * f.floors]); }
        return wb.build();
    }

    const MepDesign = { BASIS, DEF, KIND, FIX, SYM, roomKind, design, draw, report, flowLs, pprFor, cableFor, mcbFor, inPoly };
    global.MepDesign = MepDesign;
    if (typeof module !== 'undefined' && module.exports) module.exports = MepDesign;
})(typeof window !== 'undefined' ? window : globalThis);
