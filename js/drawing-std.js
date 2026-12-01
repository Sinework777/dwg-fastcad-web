/**
 * International drawing conventions – one place that knows how drawings from different countries and
 * offices are written, so the take-off engines can read them and the user can look them up.
 *
 *   DrawingStd.words(text, opts)   foreign plan / room / member words → the English the engines read
 *   DrawingStd.bar(text)           bar call-outs of other standards (H12-200, #4 @ 12" O.C., 12Ø @ 150 …) → "Ø12 c/c 200"
 *   DrawingStd.pipe(text)          DN / inch pipe sizes → "Ø25"
 *   DrawingStd.term(name)          symbol / layer names in other languages → English key words
 *   DrawingStd.layerInfo(name)     AIA-NCS, BS 1192, ISO 13567 / SfB and translated layer names
 *   DrawingStd.layerRole(name)     wall / door / window … for the architectural reader
 *   DrawingStd.discipline(d, name) which discipline a drawing belongs to (also mechanical, fire, civil)
 *   DrawingStd.unitsOf(d)            inch / foot drawings
 *   DrawingStd.decode(text)        plain-language meaning of a notation
 *   DrawingStd.explain(d, name)    everything found in one drawing
 *   DrawingStd.ABBR / SYMBOLS / NOTATION / STANDARDS – the reference shown in the Drawing guide
 */
(function (global) {
    'use strict';

    const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
    const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'TH' : n % 10 === 1 ? 'ST' : n % 10 === 2 ? 'ND' : n % 10 === 3 ? 'RD' : 'TH');
    const DISC = { G: 'General', A: 'Architectural', S: 'Structural', P: 'Plumbing / sanitary', M: 'Mechanical (HVAC)', E: 'Electrical', F: 'Fire protection', C: 'Civil / site' };

    // ══ 1. Abbreviations ═══════════════════════════════════════════════════
    // ABBR = meaning ; disciplines.  More than one meaning: separated by " | " with its own discipline.
    const ABBR_SRC = `
AB=Anchor bolt;S
ABV=Above;G
AC=Air conditioning;M | Alternating current;E | Asphaltic concrete;C
ACU=Air conditioning unit;M
AD=Access door;A | Area drain;P
AFF=Above finished floor;G
AFFL=Above finished floor level;G
AFL=Above floor level;G
AGL=Above ground level;G
AHU=Air handling unit;M
AL=Aluminium;A
ALUM=Aluminium;A
ALT=Alternate;G
ANSI=American National Standards Institute;G
APPROX=Approximate;G
ARCH=Architectural;A
ASTM=ASTM International (materials standard);G
ATS=Automatic transfer switch;E
AV=Air vent;P | Air valve;M
AVG=Average;G
AWG=American wire gauge (conductor size);E
BBS=Bar bending schedule;S
BD=Bidet;P | Board;A
BDD=Backdraft damper;M
BF=Bottom face;S | Both faces;S
BFL=Below floor level;G
BH=Bore hole;C
BLDG=Building;G
BLK=Block;A
BM=Beam;S | Bench mark;C
BMS=Building management system;M
BOB=Bottom of beam;S
BOF=Bottom of footing;S
BOP=Bottom of pipe;P
BOQ=Bill of quantities;G
BOS=Bottom of steel;S
BOT=Bottom;G
BRC=Welded steel fabric (mesh) reinforcement;S
BRG=Bearing;S
BS=British Standard;G | Both sides;G
BSMT=Basement;G
BT=Bath tub;P
BTM=Bottom;G
BW=Both ways;S | Brick wall;A
B/W=Both ways;S
B1=Bottom layer, outer bars;S
B2=Bottom layer, second bars;S
CB=Circuit breaker;E | Catch basin;C
CC=Centre to centre;G
C/C=Centre to centre;G
CCTV=Closed circuit television;E
CD=Condensate drain;M | Ceiling diffuser;M
CHB=Concrete hollow block;A
CHS=Circular hollow section;S
CHW=Chilled water;M
CHWR=Chilled water return;M
CHWS=Chilled water supply;M
CI=Cast iron;P
CIP=Cast in place;S
CJ=Construction joint;S | Control joint;A
CL=Centre line;G | Ceiling level;A
CLG=Ceiling;A
CLR=Clear;G
CMU=Concrete masonry unit (block);A
CO=Clean out;P | Carbon monoxide;M
COL=Column;S
CONC=Concrete;S
CONN=Connection;G
CONT=Continuous;G
CP=Chrome plated;P | Control panel;E
CPVC=Chlorinated PVC pipe;P
CRS=Centres (spacing);G
CTRS=Centres (spacing);G
CT=Ceramic tile;A | Current transformer;E | Cooling tower;M
CU=Copper;E | Condensing unit;M
CV=Check (non-return) valve;P
CW=Cold water;P
CWP=Cold water pipe;P
CWS=Cold water supply;P | Condenser water supply;M
CWR=Condenser water return;M
DB=Distribution board;E | Dry bulb;M
DC=Direct current;E
DCW=Domestic cold water;P
DET=Detail;G
DF=Drinking fountain;P
DHW=Domestic hot water;P
DI=Ductile iron;P
DIA=Diameter;G
DIM=Dimension;G
DIN=German standard (Deutsches Institut für Normung);G
DL=Dead load;S
DN=Nominal diameter (pipe size, mm);P | Down;G
DOL=Direct on line starter;E
DP=Down pipe;P | Distribution panel;E | Double pole;E
DPC=Damp proof course;A
DPM=Damp proof membrane;A
DR=Door;A | Drain;P
DS=Down spout;P
DWG=Drawing;G
DWV=Drain, waste and vent;P
DX=Direct expansion (cooling);M
EA=Each;G | Exhaust air;M
EC=Empty conduit;E | Eurocode;S
EE=Each end;S
EF=Each face;S | Exhaust fan;M
EGL=Existing ground level;C
EJ=Expansion joint;G
EL=Elevation (level);G | Electrical;E
ELB=Earth leakage breaker;E
ELCB=Earth leakage circuit breaker;E
ELEC=Electrical;E
ELEV=Elevation;A | Elevator;A
EM=Emergency;E
EMT=Electrical metallic tubing (conduit);E
EN=European standard;G
EOS=Edge of slab;S
EQ=Equal;G
EQUIP=Equipment;G
ES=Each side;S
EW=Each way;S
EWC=Electric water cooler;P | European water closet;P
EWH=Electric water heater;P
EXH=Exhaust;M
EXIST=Existing;G
EXP=Expansion;G
EXT=External / exterior;G
FA=Fire alarm;F | Fresh air;M
FACP=Fire alarm control panel;F
FAI=Fresh air intake;M
FB=Floor beam;S | Flat bar;S
FBO=Furnished by others;G
FCL=Finished ceiling level;A
FCO=Floor clean out;P
FCU=Fan coil unit;M | Fused connection unit;E
FD=Floor drain;P | Fire damper;M
FDC=Fire department connection;F
FDN=Foundation;S
FE=Fire extinguisher;F
FF=Far face;S | Finished floor;A
FFE=Finished floor elevation;A
FFL=Finished floor level;A
FGL=Finished ground level;C
FH=Fire hydrant;F
FHC=Fire hose cabinet;F
FHR=Fire hose reel;F
FIN=Finish;A
FL=Floor level;A | Floor;A
FLR=Floor;A
FOC=Face of concrete;S
FP=Fire protection;F
FS=Far side;S | Full size;G | Flow switch;F
FSD=Fire and smoke damper;M
FSL=Finished surface / structural level;A
FTG=Footing;S
FW=Fillet weld;S | Fire water;F
FWD=Forward;G
GA=General arrangement;G | Gauge;G
GALV=Galvanised;G
GB=Grade (ground) beam;S | Gypsum board;A
GF=Ground floor;A
GFCI=Ground-fault protected socket;E
GFI=Ground-fault protected socket;E
GI=Galvanised iron;P
GL=Ground level;C | Grid line;G | Glass;A
GMS=Galvanised mild steel;S
GND=Ground (earth);E
GRC=Galvanised rigid conduit;E
GS=Galvanised steel;P
GSM=Galvanised sheet metal;M
GT=Grease trap;P
GV=Gate valve;P
GWB=Gypsum wall board;A
GYP=Gypsum;A
HB=Hand wash basin;P | Hose bibb (tap);P
HCB=Hollow concrete block;A
HD=Heavy duty;G | Head;A
HDPE=High density polyethylene pipe;P
HEX=Heat exchanger;M
HL=High level;G
HOR=Horizontal;G
HORIZ=Horizontal;G
HP=High point;C | Horse power;M | Heat pump;M
HR=Hose reel;F
HRB=Hot-rolled ribbed bar (China);S
HSFG=High strength friction grip bolt;S
HT=Height;G | High tension (voltage);E
HV=High voltage;E
HVAC=Heating, ventilation and air conditioning;M
HW=Hot water;P
HWB=Hand wash basin;P
HWR=Hot water return;P
HWS=Hot water supply;P
HYS=High yield steel;S
IC=Inspection chamber;P | Intercom;E
ID=Inside diameter;G
IEC=International Electrotechnical Commission;E
IF=Inside face;S | Isolated footing;S
IL=Invert level;P
INSUL=Insulation;G
INT=Internal / interior;G
INV=Invert;P
IP=Ingress protection rating;E | Intersection point;C
IS=Indian Standard;G
ISO=International Organization for Standardization;G | Isolator;E
IWH=Instant water heater;P
JB=Junction box;E
JT=Joint;G
KS=Kitchen sink;P
KVA=Kilovolt-ampere;E
KW=Kilowatt;E
LAV=Lavatory (wash basin);P
LDB=Lighting distribution board;E
LG=Long;G
LL=Live load;S | Low level;G
LP=Lighting panel;E | Low point;C | Light point;E
LPG=Liquefied petroleum gas;M
LT=Low tension (voltage);E | Light;E
LTG=Lighting;E
LV=Low voltage;E
LVL=Level;G
MAX=Maximum;G
MCB=Miniature circuit breaker;E
MCC=Motor control centre;E
MCCB=Moulded case circuit breaker;E
MDB=Main distribution board;E
MDF=Main distribution frame (telephone);E | Medium density fibreboard;A
MECH=Mechanical;M
MEP=Mechanical, electrical and plumbing;G
MH=Manhole;P
MIN=Minimum;G
MISC=Miscellaneous;G
MO=Masonry opening;A
MS=Mild steel;S
MSL=Mean sea level;C
MTD=Mounted;G
MTL=Metal;G
NB=Nominal bore (pipe size);P
NC=Normally closed;M
NF=Near face;S
NGL=Natural ground level;C
NIC=Not in contract;G
NO=Normally open;M
NOM=Nominal;G
NPS=Nominal pipe size (inches);P
NRV=Non-return valve;P
NS=Near side;S
NTS=Not to scale;G
OA=Outside air;M | Overall;G
OC=On centre (spacing);G
O/C=On centre (spacing);G
OD=Outside diameter;G | Overflow drain;P
OF=Outside face;S | Overflow;P
OFCI=Owner furnished, contractor installed;G
OH=Overhead;G
OPNG=Opening;G
OPP=Opposite;G
OS&Y=Outside screw and yoke valve;F
PB=Push button;E | Pull box;E
PC=Precast;S | Point of curve;C
PCC=Plain cement concrete;S
PDB=Power distribution board;E
PE=Polyethylene;P
PH=Phase;E
PL=Plate;S | Property line;C
PLBG=Plumbing;P
PNL=Panel;E
PP=Power panel;E | Polypropylene;P
PPR=Polypropylene random pipe (water supply);P
PRV=Pressure reducing valve;P
PSI=Pounds per square inch;G
PT=Pressure treated;A | Point of tangent;C | Post-tensioned;S
PVC=Polyvinyl chloride (pipe / conduit);P
QTY=Quantity;G
RA=Return air;M
RAD=Radius;G
RAG=Return air grille;M
RB=Roof beam;S
RC=Reinforced concrete;S
RCC=Reinforced cement concrete;S
RCBO=Residual current breaker with overcurrent protection;E
RCD=Residual current device;E
RCP=Reflected ceiling plan;A | Reinforced concrete pipe;C
RD=Roof drain;P | Road;C
REF=Reference;G | Refrigerator;A
REINF=Reinforcement;S
REQD=Required;G
REV=Revision;G
RF=Raised floor;A | Roof;A
RFL=Roof level;A
RHS=Rectangular hollow section;S
RL=Reduced level;C | Roof level;A
RM=Room;A
RMU=Ring main unit;E
RO=Rough opening;A
RSJ=Rolled steel joist;S
RWDP=Rain water down pipe;P
RWL=Rain water leader;P
RWO=Rain water outlet;P
RWP=Rain water pipe;P
SA=Supply air;M
SAD=Supply air diffuser;M
SAN=Sanitary;P
SC=Scale;G | Solid core;A | Sub-column;S
SCH=Schedule;G
SD=Smoke detector;F | Storm drain;C | Shop drawing;G
SDB=Sub distribution board;E
SECT=Section;G
SF=Square foot;G | Strip footing;S
SFL=Structural floor level;S
SH=Shower;P
SHS=Square hollow section;S
SHT=Sheet;G
SIM=Similar;G
SK=Sink;P
SL=Slab level;S | Structural level;S
SLD=Single line diagram;E
SMDB=Sub-main distribution board;E
SO=Socket outlet;E
SOG=Slab on grade;S
SOP=Setting out point;G
SP=Soil pipe;P | Single pole;E | Sprinkler;F | Static pressure;M
SPEC=Specification;G
SPN=Single pole and neutral;E
SQ=Square;G
SS=Stainless steel;G | Sanitary sewer;P | Soil stack;P
SSL=Structural slab level;S
SSO=Switched socket outlet;E
ST=Stair;A | Stirrup;S | Storm;P
STD=Standard;G
STIFF=Stiffener;S
STIR=Stirrup;S
STL=Steel;S
STP=Sewage treatment plant;P
STR=Structural;S
STRUCT=Structural;S
SUSP=Suspended;A
SV=Stop valve;P | Solenoid valve;M
SVP=Soil and vent pipe;P
SW=Switch;E | Storm water;P | Shear wall;S
SWA=Steel wire armoured cable;E
SWG=Standard wire gauge;G
SWL=Safe working load;S
SYM=Symmetrical;G
TB=Tie beam;S | Top of beam;S | Terminal box;E
T&B=Top and bottom;S
T&G=Tongue and groove;A
TBM=Temporary bench mark;C
TC=Top of concrete;S | Top of curb;C
TEL=Telephone;E
TEMP=Temporary;G | Temperature;M
TF=Top face;S | Top of footing;S
THK=Thick;G
TOB=Top of beam;S
TOC=Top of concrete;S
TOF=Top of footing;S
TOP=Top of pipe;P
TOS=Top of steel;S | Top of slab;S
TOW=Top of wall;A
TP=Triple pole;E | Trap primer;P
TPN=Triple pole and neutral;E
TV=Television outlet;E
TYP=Typical;G
T1=Top layer, outer bars;S
T2=Top layer, second bars;S
UB=Universal beam;S
UC=Universal column;S
UFFL=Underside of finished floor level;A
UG=Underground;G
UGT=Underground tank;P
UNO=Unless noted otherwise;G
UON=Unless otherwise noted;G
UPS=Uninterruptible power supply;E
UPVC=Unplasticised PVC (pipe);P
UR=Urinal;P
US=Underside;G
U/S=Underside;G
USB=Underside of beam;S
V=Volt;E | Vent;P
VAV=Variable air volume box;M
VB=Vapour barrier;A | Vacuum breaker;P
VC=Vent cap;P | Vitrified clay pipe;P
VCD=Volume control damper;M
VCT=Vinyl composition tile;A
VD=Volume damper;M
VERT=Vertical;G
VFD=Variable frequency drive;E
VIF=Verify in field;G
VP=Vent pipe;P
VRF=Variable refrigerant flow system;M
VRV=Variable refrigerant volume system;M
VS=Vent stack;P
VTR=Vent through roof;P
W=Watt;E | Waste;P | Width;G | Window;A
WB=Wash basin;P | Wet bulb;M
WC=Water closet;P
WCO=Wall clean out;P
WD=Wood;A
WF=Wide flange steel section;S
WH=Water heater;P | Wall hydrant;P
WHB=Wash hand basin;P
WL=Water level;C | Wind load;S
WM=Water meter;P | Washing machine;P
WP=Waterproof / weatherproof;G | Working point;S | Waste pipe;P
WS=Water supply;P | Water stop;S
WT=Weight;G | Water tank;P
WWF=Welded wire fabric (mesh);S
WWM=Welded wire mesh;S
WWP=Waste water pipe;P
XLPE=Cross-linked polyethylene cable insulation;E
YS=Yield strength;S
`;
    const ABBR = [];            // [{ a, key, means: [{ t, d }] }]
    const ABBR_KEY = {};
    const keyA = s => String(s).toUpperCase().replace(/[.\s]/g, '');
    for (const ln of ABBR_SRC.split('\n')) {
        const i = ln.indexOf('='); if (i < 1) continue;
        const a = ln.slice(0, i).trim(), means = ln.slice(i + 1).split(' | ').map(p => { const j = p.lastIndexOf(';'); return { t: p.slice(0, j).trim(), d: p.slice(j + 1).trim() }; });
        const it = { a, key: keyA(a), means }; ABBR.push(it); ABBR_KEY[it.key] = it;
    }
    // abbreviations that are also ordinary words or marks: only read when written with dots or a slash
    const PLAIN = new Set(['NO', 'DO', 'AT', 'TO', 'IN', 'ON', 'AS', 'IS', 'OR', 'BY', 'OF', 'UP', 'SO', 'ALL', 'V', 'W', 'MAX', 'MIN', 'EL', 'ST', 'DN', 'EA', 'ES', 'EN', 'PC', 'PL', 'RD', 'RM', 'SQ', 'SK', 'SIM', 'REF', 'REV', 'B1', 'B2', 'T1', 'T2', 'AB', 'AD', 'CB', 'CD', 'CT', 'CU', 'FL', 'FS', 'HD', 'HP', 'HR', 'HT', 'IF', 'IP', 'IS', 'JT', 'LG', 'LL', 'LP', 'LT', 'OA', 'OF', 'OH', 'PB', 'PE', 'PH', 'PP', 'PT', 'RA', 'RF', 'RL', 'SA', 'SC', 'SF', 'SL', 'SP', 'SV', 'TC', 'TF', 'TP', 'US', 'VB', 'VD', 'VS', 'WB', 'WD', 'WF', 'WL', 'WT', 'BM', 'BS', 'BW', 'AC', 'DC', 'DR', 'DS', 'EC', 'EE', 'EF', 'EQ', 'FA', 'FB', 'FE', 'FF', 'FH', 'GA', 'GL', 'GS', 'HL', 'IC', 'ID', 'IL', 'MO', 'MS', 'NB', 'NC', 'NF', 'NS', 'OC', 'OD', 'RC', 'RO', 'SD', 'SS', 'SW', 'TB', 'UB', 'UC', 'UG', 'VP', 'CL', 'CO', 'CP', 'CW', 'DL', 'DX', 'EW', 'CJ', 'EJ', 'CI', 'DI', 'GI', 'AV', 'BD', 'BF', 'BH', 'BT']);
    const NEVER = new Set(['NO', 'DO', 'AT', 'TO', 'IN', 'ON', 'AS', 'IS', 'OR', 'BY', 'OF', 'UP', 'SO', 'ALL', 'TOP', 'MAX', 'MIN', 'V', 'W']);
    function abbr(token, disc) {
        const it = ABBR_KEY[keyA(token)]; if (!it) return null;
        const order = it.means.slice().sort((a, b) => (b.d === disc) - (a.d === disc));
        return { a: it.a, means: order, text: order.map(m => m.t).join(' / ') };
    }

    // ══ 2. Words of other languages (titles, rooms, members) ═════════════════
    const ORDW = [['PRIMER[OA]?|PRIMEIR[OA]|PRIMO|PREMIERE?|ERSTE[SRN]?', 1], ['SEGUND[OA]|SECONDO|DEUXIEME|ZWEITE[SRN]?', 2], ['TERCER[OA]?|TERCEIR[OA]|TERZO|TROISIEME|DRITTE[SRN]?', 3], ['CUART[OA]|QUATRIEME|VIERTE[SRN]?', 4], ['QUINT[OA]|CINQUIEME|FUNFTE[SRN]?', 5]];
    const ordWord = w => { for (const [p, n] of ORDW) if (new RegExp('^(?:' + p + ')$').test(w)) return n; return 0; };
    const OW = ORDW.map(o => o[0]).join('|');
    const FLOORW = 'PISO|NIVEL|ANDAR|PAVIMENTO|PLANTA|PIANO|ETAGE|OBERGESCHOSS|STOCK|KAT';
    // [source (on folded upper-case text), replacement | function]
    const WORDS = [
        // floors
        ['REZ[- ]DE[- ]CHAUSSEE|\\bRDC\\b|ERDGESCHOSS|\\bEG\\b(?=\\s|$)|PLANTA BAJA|PISO TERREO|\\bTERREO\\b|RES[- ]DO[- ]CHAO|PIANO TERRA|PIANOTERRA|ZEMIN KAT', 'GROUND FLOOR'],
        ['SOUS[- ]SOL|KELLERGESCHOSS|UNTERGESCHOSS|\\bKELLER\\b|\\bSOTANO\\b|SUBSOLO|SEMINTERRATO|\\bINTERRATO\\b|BODRUM KAT', 'BASEMENT'],
        ['(\\d{1,2})\\s*(?:ER|ERE|EME|E|ND|º|°|O|A|\\.)?\\s*(?:ETAGE|OBERGESCHOSS|\\bOG\\b|PISO|ANDAR|PAVIMENTO|\\bKAT\\b)', (m, n) => ordinal(+n) + ' FLOOR'],
        ['(?:PISO|NIVEL|PLANTA|ANDAR|ETAGE)\\s+(\\d{1,2})(?![.,\\d])', (m, n) => ordinal(+n) + ' FLOOR'],
        ['\\b(' + OW + ')\\s+(?:' + FLOORW + ')\\b', (m, w) => ordinal(ordWord(w)) + ' FLOOR'],
        ['\\b(?:' + FLOORW + ')\\s+(' + OW + ')\\b', (m, w) => ordinal(ordWord(w)) + ' FLOOR'],
        ['ETAGE COURANT|PLANTA TIPO|PAVIMENTO TIPO|PIANO TIPO|REGELGESCHOSS|NORMALGESCHOSS', 'TYPICAL FLOOR PLAN'],
        ['TOITURE[- ]TERRASSE|\\bTOITURE\\b|DACHGESCHOSS|DACHAUFSICHT|\\bDACH\\b|PLANTA (?:DE )?(?:CUBIERTAS?|TECHOS?|COBERTURA)|\\bAZOTEA\\b|\\bCUBIERTA\\b|\\bCOBERTURA\\b|\\bCOPERTURA\\b|\\bCATI\\b', 'ROOF PLAN'],
        ['\\bTERRASSE\\b|\\bTERRAZA\\b|\\bTERRACO\\b', 'TERRACE'],
        // views
        ['PLAN(?:TA)? (?:DE |DES |DE LA |DAS? )?(?:FONDATIONS?|CIMENTACION|CIMIENTOS|FUNDACAO|FUNDACOES)|FUNDAMENTPLAN|PIANTA (?:DELLE )?FONDAZIONI', 'FOUNDATION PLAN'],
        ['\\bGRUNDRISS\\b|\\bPIANTA\\b|\\bPLANTA\\b|VUE EN PLAN', 'FLOOR PLAN'],
        ['\\bCOUPE\\b|\\bSCHNITT\\b|\\bCORTE\\b|\\bSECCION\\b|\\bSECAO\\b|\\bSEZIONE\\b|\\bKESIT\\b', 'SECTION'],
        ['\\bFACADE\\b|\\bANSICHT\\b|\\bFACHADA\\b|\\bELEVACION\\b|\\bALCADO\\b|\\bPROSPETTO\\b|\\bGORUNUS\\b', 'ELEVATION'],
        ['\\bECHELLE\\b|\\bMASS?STAB\\b|\\bESCALA\\b|\\bSCALA(?=\\s*1\\s*[:/])|\\bOLCEK\\b', 'SCALE'],
        ['\\bNIVEAU\\b|\\bHOHE\\b|\\bKOTE\\b|\\bQUOTA\\b', 'LEVEL'],
        // structure
        ['\\bFONDATIONS?\\b|\\bFUNDAMENTE?\\b|\\bCIMENTACION\\b|\\bCIMIENTOS\\b|\\bFUNDACAO\\b|\\bFUNDACOES\\b|\\bFONDAZION[EI]\\b|\\bTEMEL\\b', 'FOUNDATION'],
        ['\\bSEMELLES?\\b|\\bZAPATAS?\\b|\\bSAPATAS?\\b|\\bPLINT[OI]\\b|EINZELFUNDAMENT', 'FOOTING'],
        ['\\bLONGRINES?\\b|VIGA DE (?:CIMENTACION|AMARRE|FUNDACAO)|\\bBALDRAME\\b', 'GRADE BEAM'],
        ['\\bPOUTRES?\\b|\\bUNTERZUG\\b|\\bBALKEN\\b|\\bTRAGER\\b|\\bVIGAS?\\b|\\bTRAV[EI]\\b|\\bKIRIS\\b', 'BEAM'],
        ['\\bPOTEAUX?\\b|\\bSTUTZEN?\\b|\\bSTUETZEN?\\b|\\bCOLUMNAS?\\b|\\bPILAR(?:ES)?\\b|\\bPILASTR[OI]\\b|\\bKOLON\\b', 'COLUMN'],
        ['\\bDALLE\\b|\\bPLANCHER\\b|\\bDECKE\\b|\\bBODENPLATTE\\b|\\bLOSA\\b|\\bLAJE\\b|\\bSOLAIO\\b|\\bSOLETTA\\b|\\bDOSEME\\b', 'SLAB'],
        ['\\bFERRAILLAGE\\b|\\bARMATURES?\\b|\\bBEWEHRUNG(?:SPLAN)?\\b|\\bARMADURAS?\\b|\\bARMADO\\b|\\bREFUERZO\\b|\\bARMACAO\\b|\\bARMATURA\\b|\\bDONATI\\b', 'REINFORCEMENT'],
        ['\\bCADRES?\\b|\\bETRIERS?\\b|\\bBUGEL\\b|\\bESTRIBOS?\\b|\\bSTAFFE\\b|\\bETRIYE\\b', 'STIRRUP'],
        ['\\bCOFFRAGE\\b|\\bSCHALPLAN\\b|\\bENCOFRADO\\b|\\bFORMAS\\b|\\bCARPENTERIA\\b', 'LAYOUT'],
        ['\\bESCALIERS?\\b|\\bTREPPE\\b|\\bESCALERAS?\\b|\\bESCADAS?\\b|\\bSCALA\\b|\\bMERDIVEN\\b', 'STAIR'],
        ['\\bBETON\\b|\\bHORMIGON\\b|\\bCONCRETO\\b|\\bCALCESTRUZZO\\b', 'CONCRETE'],
        // rooms
        ['\\bCHAMBRE\\b|SCHLAFZIMMER|\\bDORMITORIO\\b|\\bRECAMARA\\b|\\bHABITACION\\b|CAMERA DA LETTO|\\bYATAK ODASI\\b', 'BEDROOM'],
        ['\\bCUISINE\\b|\\bKUCHE\\b|\\bKUECHE\\b|\\bCOCINA\\b|\\bCOZINHA\\b|\\bCUCINA\\b|\\bMUTFAK\\b', 'KITCHEN'],
        ['\\bSEJOUR\\b|\\bSALON\\b|WOHNZIMMER|SALA DE ESTAR|\\bSOGGIORNO\\b|\\bSALA\\b', 'LIVING'],
        ['SALLE A MANGER|ESSZIMMER|\\bCOMEDOR\\b|SALA DE JANTAR|SALA DA PRANZO', 'DINING'],
        ['SALLE DE BAINS?|SALLE D\'EAU|BADEZIMMER|\\bBAD\\b|\\bBANO\\b|\\bBANHEIRO\\b|\\bBAGNO\\b|\\bBANYO\\b', 'BATH'],
        ['\\bTOILETTES?\\b|\\bASEO\\b|\\bSANITARIOS\\b|\\bLAVABO\\b(?= ROOM)|\\bTUVALET\\b', 'TOILET'],
        ['\\bCOULOIR\\b|\\bFLUR\\b|\\bPASILLO\\b|\\bCORREDOR\\b|\\bCORRIDOIO\\b|\\bKORIDOR\\b', 'CORRIDOR'],
        ['\\bBUREAU\\b|\\bBURO\\b|\\bBUERO\\b|\\bOFICINA\\b|\\bESCRITORIO\\b|\\bUFFICIO\\b|\\bOFIS\\b', 'OFFICE'],
        ['\\bMAGASIN\\b|\\bBOUTIQUE\\b|\\bLADEN\\b|\\bTIENDA\\b|\\bLOJA\\b|\\bNEGOZIO\\b|\\bDUKKAN\\b', 'SHOP'],
        ['\\bDEPOT\\b|\\bLAGER\\b|\\bBODEGA\\b|\\bDEPOSITO\\b|\\bRIPOSTIGLIO\\b', 'STORE'],
        ['\\bBALCON\\b|\\bBALKON\\b|\\bBALCAO\\b|\\bVARANDA\\b|\\bBALCONE\\b', 'BALCONY'],
        // services
        ['\\bELECTRICITE\\b|\\bELECTRIQUES?\\b|\\bELEKTRO\\w*|\\bELECTRIC[AO]S?\\b|\\bELETRIC[AO]S?\\b|\\bELETTRIC[OA]\\b|\\bELEKTRIK\\b', 'ELECTRICAL'],
        ['\\bECLAIRAGE\\b|\\bBELEUCHTUNG\\b|\\bILUMINACION\\b|\\bILUMINACAO\\b|\\bALUMBRADO\\b|\\bILLUMINAZIONE\\b|\\bAYDINLATMA\\b', 'LIGHTING'],
        ['PRISES? DE COURANT|\\bPRISES\\b|\\bSTECKDOSEN?\\b|\\bTOMACORRIENTES?\\b|\\bENCHUFES?\\b|\\bTOMADAS?\\b|\\bPRESE\\b|\\bPRIZ\\b', 'SOCKET'],
        ['\\bPLOMBERIE\\b|\\bFONTANERIA\\b|\\bPLOMERIA\\b|\\bIDRAULICO\\b', 'PLUMBING'],
        ['\\bSANITAIRES?\\b|\\bSANITAR\\w*|\\bHIDROSANITARI\\w+|\\bHIDRAULIC[AO]\\b|\\bSIHHI TESISAT\\b', 'SANITARY'],
        ['\\bASSAINISSEMENT\\b|\\bEVACUATION\\b|\\bENTWASSERUNG\\b|\\bDESAGUES?\\b|\\bDRENAJE\\b|\\bESGOTO\\b|\\bSCARICHI\\b|\\bFOGNATURA\\b', 'DRAINAGE'],
        ['ALIMENTATION EN EAU|ADDUCTION D\'EAU|WASSERVERSORGUNG|AGUA POTABLE|ABASTECIMIENTO DE AGUA|AGUA FRIA|ADDUZIONE', 'WATER SUPPLY'],
        ['EAUX USEES|EAUX VANNES|\\bABWASSER\\b|SCHMUTZWASSER|AGUAS (?:NEGRAS|RESIDUALES|SERVIDAS)|ACQUE NERE', 'WASTE WATER'],
        ['EAUX PLUVIALES|REGENWASSER|AGUAS? (?:LLUVIAS?|PLUVIALES?)|ACQUE PIOVANE', 'RAIN WATER'],
        ['\\bCLIMATISATION\\b|\\bKLIMA\\w*|\\bLUFTUNG\\b|AIRE ACONDICIONADO|AR CONDICIONADO|\\bCLIMATIZACION\\b|\\bCLIMATIZZAZIONE\\b|\\bHAVALANDIRMA\\b', 'AIR CONDITIONING'],
        ['\\bINSTALACION(?:ES)?\\b|\\bINSTALACAO\\b|\\bIMPIANTO\\b|\\bTESISAT\\b', 'INSTALLATION']
    ].map(([s, r]) => [new RegExp(s, 'g'), r]);
    const WORDS_ANY = new RegExp(WORDS.map(w => w[0].source).join('|'));
    const LEVELS = [
        [/\bLEVEL\s*0{1,2}(?![.,\d])|\bG\s*\/\s*F\b|\bG\.F\.?(?=\s|$)|\bGF\b(?=\s+(?:PLAN|LAYOUT))/g, 'GROUND FLOOR'],
        [/\b(?:LEVEL|LVL|STOREY|STORY)\s*0?(\d{1,2})(?![.,\d'"])/g, (m, n) => ordinal(+n) + ' FLOOR'],
        [/\b(\d{1,2})\s*\/\s*F\b/g, (m, n) => ordinal(+n) + ' FLOOR']
    ];
    /** Plan / room / member words of other languages → English. Text without such words comes back unchanged. */
    function words(text, opts) {
        const raw = String(text || ''); if (raw.length < 2 || raw.length > 240) return raw;
        const s0 = fold(raw).toUpperCase(); let s = s0, hit = false;
        if (WORDS_ANY.test(s)) for (const [rx, rep] of WORDS) { rx.lastIndex = 0; if (rx.test(s)) { rx.lastIndex = 0; s = s.replace(rx, rep); hit = true; } }
        if (opts && opts.levels && /LEVEL|LVL|STOR|\/\s*F\b|G\.?F/.test(s) && !/\b(FIRST|SECOND|THIRD|GROUND|\d(ST|ND|RD|TH))\b/.test(s)) for (const [rx, rep] of LEVELS) { rx.lastIndex = 0; if (rx.test(s)) { rx.lastIndex = 0; s = s.replace(rx, rep); hit = true; } }
        if (!hit || s === s0) return raw;
        s = s.replace(/\bFLOOR PLAN\s+(GROUND FLOOR|BASEMENT|\d+\w\w FLOOR)/, '$1 PLAN').replace(/\bFLOOR FLOOR\b/g, 'FLOOR').replace(/\s+/g, ' ').trim();
        // "PLANTA BAJA", "1. OBERGESCHOSS", "PIANO PRIMO" written alone are the title of that floor's plan
        if (s.length < 60 && /^(?:TYPICAL )?(?:GROUND FLOOR|BASEMENT|\d+\w\w FLOOR)\b/.test(s) && !/PLAN|LAYOUT|SECTION|ELEVATION|DETAIL|LEVEL/.test(s) && /PLANTA|PIANO|PISO|ETAGE|GESCHOSS|CHAUSSEE|SOL\b|TERREO|ANDAR|KAT\b|PAVIMENTO/.test(s0)) s = s.replace(/^((?:TYPICAL )?(?:GROUND FLOOR|BASEMENT|\d+\w\w FLOOR))/, '$1 PLAN');
        return s;
    }

    // ══ 3. Symbol and layer names ═══════════════════════════════════════════
    const TERMS = [
        // electrical
        ['wechselschalter|va[- ]et[- ]vient|conmutador|deviatore|vaevien', 'two way switch'],
        ['serienschalter|double allumage|doble interruptor', 'two gang switch'],
        ['schalter|interrupteur|interruptor|interruttore|anahtar|apagador', 'switch'],
        ['doppelsteckdose|prise double|toma doble|tomada dupla', 'double socket'],
        ['steckdose|prise|tomacorriente|toma ?corriente|enchufe|tomada|presa|priz|contacto', 'socket'],
        ['\\bgfci\\b|\\bgfi\\b|receptacle|\\bdsso\\b|\\bsso\\b|convenience outlet', 'socket'],
        ['leuchtstoff|fluorescente|tube fluo|reglette|tubo fluorescente|floresan', 'fluorescent'],
        ['wandleuchte|applique|aplique|arandela|aplik', 'wall light'],
        ['notleuchte|eclairage de secours|emergencia|emergenza|acil', 'emergency'],
        ['deckenleuchte|plafonnier|plafon|plafoniera|leuchte|luminaire|luminaria|lampara|lampada|armatur|punto de luz|point lumineux|ponto de luz|aydinlatma', 'light'],
        ['unterverteil|verteiler|tableau|tablero|quadro|pano|coffret|centro de carga', 'distribution board'],
        ['ventilator|ventilateur|ventilador|ventilatore|vantilator', 'fan'],
        ['klingel|sonnette|timbre|campanello|campainha|zil', 'bell'],
        ['telefon|telephone|telefono|telefone', 'telephone'],
        ['fernseh|television|televisor|antenne|antena', 'tv'],
        ['abzweigdose|boite de derivation|caja de (?:paso|registro|conexion)|caixa de passagem|scatola di derivazione|buat', 'junction box'],
        // sanitary
        ['waschbecken|waschtisch|lavabo|lave[- ]mains|lavatorio|lavamanos|lavandino|\\blav\\b|lavatory', 'basin'],
        ['spule|spuele|evier|fregadero|lavaplatos|lavello|pia de cozinha|eviye|tarja', 'kitchen sink'],
        ['dusche|douche|ducha|doccia|chuveiro|regadera|\\bdus\\b', 'shower'],
        ['badewanne|baignoire|banera|tina|vasca|banheira|kuvet', 'bath tub'],
        ['klosett|toilette|inodoro|sanitario|excusado|vaso sanitario|bacia|klozet|water closet|cuvette', 'wc'],
        ['pissoir|urinoir|urinario|mingitorio|mictorio|orinatoio|pisuar', 'urinal'],
        ['bodenablauf|siphon de sol|sumidero|coladera|ralo|piletta|sumidouro|suzgec|\\bfloor sink\\b', 'floor drain'],
        ['ruckschlag|rueckschlag|anti[- ]retour|clapet|retencion|ritegno|cekvalf', 'check valve'],
        ['absperr|ventil|vanne|robinet d\'arret|valvula|valvola|llave de paso|vana|registro', 'valve'],
        ['schacht|regard|arqueta|registro sanitario|pozzetto|caixa de inspe|pozo de visita|rogar', 'manhole'],
        ['warmwasserbereiter|boiler|chauffe[- ]eau|calentador|calefon|termotanque|scaldabagno|aquecedor|termosifon|sofben', 'water heater'],
        ['wasserzahler|compteur|contador|medidor|contatore|hidrometro|sayac', 'meter'],
        ['fallrohr|descente|bajante|pluviale|tubo de queda|yagmur', 'down pipe']
    ].map(([s, r]) => [new RegExp(s), r]);
    const PIPE_TERMS = [
        ['eau froide|kaltwasser|agua fria|acqua fredda|soguk su|\\bdcw\\b|\\bcws\\b|\\bcwp\\b|\\bdomw\\b|domestic cold', 'cold water supply'],
        ['eau chaude|warmwasser|agua caliente|acqua calda|agua quente|sicak su|\\bdhw\\b|\\bhws\\b|\\bhwr\\b|domestic hot', 'hot water'],
        ['eaux? usees?|eaux? vannes?|abwasser|schmutzwasser|aguas? (?:negras?|residuales?|servidas?)|desague|acque nere|scarico|esgoto|pis su|\\bsanr\\b|\\bsvp\\b|\\bdwv\\b|\\bsswr\\b', 'waste soil'],
        ['eaux? pluviales?|regenwasser|aguas? (?:lluvias?|pluviales?)|pluvial|yagmur|\\brwp\\b|\\brwl\\b|\\brwdp\\b|\\bstrm\\b', 'rain down pipe'],
        ['entluftung|luftung|ventilacion|ventilazione|ventilacao|havalik|\\bvtr\\b', 'vent']
    ].map(([s, r]) => [new RegExp(s), r]);
    /** English key words for a block, legend or layer name in another language ('' when nothing is known). */
    function term(name, kind) {
        const s = fold(name).toLowerCase().replace(/[_]+/g, ' ');
        const out = [];
        for (const [rx, r] of (kind === 'pipe' ? PIPE_TERMS : TERMS)) if (rx.test(s)) { out.push(r); if (kind !== 'pipe') break; }
        return out.join(' ');
    }

    // ── layer naming standards ──────────────────────────────────────────
    const AIA_DISC = { A: 'Architectural', S: 'Structural', M: 'Mechanical', P: 'Plumbing', E: 'Electrical', F: 'Fire protection', C: 'Civil', L: 'Landscape', T: 'Telecommunications', G: 'General', I: 'Interiors', Q: 'Equipment', V: 'Survey', D: 'Process', H: 'Hazardous materials', X: 'Other', Z: 'Contractor' };
    const AIA_MAJOR = {
        WALL: 'walls', DOOR: 'doors', GLAZ: 'windows and glazing', FLOR: 'floor information', CLNG: 'ceiling', ROOF: 'roof', COLS: 'columns', BEAM: 'beams', FNDN: 'foundation', SLAB: 'slabs', GRID: 'grid lines',
        ANNO: 'annotation', FURN: 'furniture', EQPM: 'equipment', STRS: 'stairs', AREA: 'areas', ELEV: 'elevations', SECT: 'sections', DETL: 'details', CASE: 'casework', HRAL: 'handrails', EVTR: 'lifts and escalators',
        JOIS: 'joists', BRAC: 'bracing', DECK: 'deck', FRAM: 'framing', METL: 'metal work', RBAR: 'reinforcing bars', TRUS: 'trusses', WELD: 'welds', ABLT: 'anchor bolts',
        DOMW: 'domestic water', SANR: 'sanitary drainage', STRM: 'storm drainage', FIXT: 'fixtures', PLUM: 'plumbing', ACID: 'acid waste', GASS: 'gas', PIPE: 'piping',
        HVAC: 'HVAC system', DUCT: 'ductwork', EXHS: 'exhaust', CWTR: 'chilled water', HWTR: 'hot water heating', CNDW: 'condenser water', REFG: 'refrigeration', STEM: 'steam', CONT: 'controls', DIFF: 'diffusers',
        LITE: 'lighting', POWR: 'power', COMM: 'communications', GRND: 'earthing', ALRM: 'alarm', CABL: 'cable tray', CTRL: 'control', SERT: 'security', AUXL: 'auxiliary systems', LTNG: 'lightning protection', CIRC: 'circuits', FEED: 'feeders', PANL: 'panels', SWCH: 'switches', DEVC: 'devices',
        SPRN: 'sprinklers', PROT: 'fire protection', STAN: 'standpipes', HALN: 'gas suppression', FIRE: 'fire system',
        TOPO: 'topography', ROAD: 'roads', PROP: 'property lines', PKNG: 'parking', SSWR: 'sanitary sewer', WATR: 'water supply', BLDG: 'building outline', PLNT: 'planting', SITE: 'site features', UTIL: 'utilities', FENC: 'fences'
    };
    const AIA_MINOR = { IDEN: 'identification tags', DIMS: 'dimensions', TEXT: 'text', NOTE: 'notes', PATT: 'hatch patterns', SYMB: 'symbols', LEGN: 'legend', TTLB: 'title block', NPLT: 'non-plotting', REDL: 'redlines', REVS: 'revisions', KEYN: 'key notes', FULL: 'full height', PRHT: 'partial height', MOVE: 'movable', FIRE: 'fire rated', EXTR: 'exterior', INTR: 'interior', ABOV: 'above', BELW: 'below', OTLN: 'outline', CNTR: 'centre lines', HIDD: 'hidden', FIXT: 'fixtures', EQPM: 'equipment', PIPE: 'pipes', SUPP: 'supply', RETN: 'return', CLNG: 'ceiling mounted', WALL: 'wall mounted', FLOR: 'floor mounted', EMER: 'emergency', EXIT: 'exit', SPCL: 'special', RISR: 'risers', TRED: 'treads', HEAD: 'headers', JAMB: 'jambs', SILL: 'sills', MULL: 'mullions', HOTW: 'hot water', COLD: 'cold water', VENT: 'vent', NUMB: 'numbers', PRIM: 'primary', SCND: 'secondary' };
    const AIA_STATUS = { N: 'new work', E: 'existing to remain', D: 'existing to demolish', F: 'future work', T: 'temporary', M: 'to be moved', X: 'not in contract', NEWW: 'new work', EXST: 'existing', DEMO: 'demolition', FUTR: 'future', TEMP: 'temporary' };
    // CI/SfB element numbers used with ISO 13567 and many European layer lists
    const SFB = { 11: 'ground, substructure', 13: 'floor beds', 16: 'foundations', 17: 'pile foundations', 21: 'external walls', 22: 'internal walls', 23: 'floors', 24: 'stairs, ramps', 27: 'roofs', 28: 'frames (columns and beams)', 31: 'external openings (windows, doors)', 32: 'internal openings (doors)', 33: 'floor openings', 34: 'balustrades', 35: 'suspended ceilings', 37: 'roof openings', 41: 'external wall finishes', 42: 'internal wall finishes', 43: 'floor finishes', 45: 'ceiling finishes', 47: 'roof finishes', 52: 'drainage, waste disposal', 53: 'water supply', 54: 'gas', 55: 'cooling', 56: 'space heating', 57: 'ventilation, air conditioning', 61: 'electrical supply', 62: 'power', 63: 'lighting', 64: 'communications', 66: 'lifts, transport', 68: 'security, protection', 71: 'circulation fittings', 72: 'furniture', 73: 'kitchen fittings', 74: 'sanitary fittings', 90: 'external works' };
    const LAYER_WORDS = [
        ['wall', 'mur|murs|wand|wande|waende|mauerwerk|muro|muros|parede|paredes|pareti|duvar|tabique'],
        ['door', 'porte|portes|tur|tuer|turen|tueren|puerta|puertas|porta|portas|kapi'],
        ['window', 'fenetre|fenetres|fenster|ventana|ventanas|finestra|finestre|janela|janelas|pencere|vitrage|verglasung'],
        ['stair', 'escalier|escaliers|treppe|treppen|escalera|escaleras|scala|scale|escada|escadas|merdiven'],
        ['furn', 'meuble|meubles|mobilier|mobel|moebel|mobiliario|muebles|arredo|arredi|mobilia|mobilya|sanitaire|sanitaires|sanitar|sanitarios|aparatos'],
        ['struct', 'poteau|poteaux|stutze|stutzen|stuetze|stuetzen|pilar|pilares|columna|columnas|pilastro|pilastri|kolon|poutre|poutres|viga|vigas|trave|travi|kiris|beton|hormigon|concreto|estructura|estrutura|struttura|tragwerk'],
        ['dim', 'cotation|cotations|cotes|bemassung|masse|masskette|cota|cotas|acotacion|quota|quote|olcu'],
        ['text', 'texte|textes|schrift|beschriftung|texto|textos|testo|testi|yazi|etiquetas|etiquettes'],
        ['axis', 'axe|axes|achse|achsen|raster|eje|ejes|asse|assi|eixo|eixos|aks|trame'],
        ['hatch', 'hachure|hachures|schraffur|schraffuren|rayado|sombreado|achurado|tratteggio|retino|hachura|hachuras|tarama'],
        ['roof', 'toit|toiture|dach|techo|cubierta|tetto|copertura|telhado|cobertura|cati'],
        ['elev', 'coupe|coupes|facade|facades|schnitt|schnitte|ansicht|ansichten|corte|cortes|fachada|fachadas|seccion|sezione|prospetto|kesit|gorunus'],
        ['note', 'cartouche|cadre|plankopf|rahmen|blattrahmen|cajetin|marco|carimbo|cartiglio|squadratura|antet']
    ].map(([r, s]) => [r, new RegExp('(^|[^a-z])(' + s + ')([^a-z]|$)')]);
    const AIA_ROLE = { WALL: 'wall', DOOR: 'door', GLAZ: 'window', STRS: 'stair', HRAL: 'stair', FURN: 'furn', EQPM: 'furn', CASE: 'furn', FIXT: 'furn', COLS: 'struct', BEAM: 'struct', FNDN: 'struct', SLAB: 'struct', FRAM: 'struct', GRID: 'axis', ROOF: 'roof', ELEV: 'elev', SECT: 'elev', ANNO: 'text' };
    const SFB_ROLE = { 21: 'wall', 22: 'wall', 24: 'stair', 27: 'roof', 28: 'struct', 31: 'window', 32: 'door', 71: 'furn', 72: 'furn', 73: 'furn', 74: 'furn' };
    /** { std, disc, role, text } for a layer name, or null when the name follows no known convention. */
    function layerInfo(name) {
        const raw = String(name || '').trim(); if (!raw || raw === '0') return null;
        const up = raw.toUpperCase();
        // AIA CAD Layer Guidelines / US National CAD Standard: D-MAJR-MINR-STATUS (Revit and most international BIM exports)
        let m = /^([ASMPEFCLTGIQVDHXZ])()[-_]([A-Z]{4})(?:[-_]([A-Z0-9]{4}))?(?:[-_]([A-Z0-9]{4}))?(?:[-_]([A-Z]{1,4}))?$/.exec(up);
        if (m && (AIA_MAJOR[m[3]] || AIA_MINOR[m[3]])) {
            const parts = [AIA_MAJOR[m[3]] || AIA_MINOR[m[3]]];
            for (const k of [m[4], m[5]]) if (k) parts.push(AIA_MINOR[k] || AIA_MAJOR[k] || AIA_STATUS[k] || k.toLowerCase());
            if (m[6] && AIA_STATUS[m[6]]) parts.push(AIA_STATUS[m[6]]);
            let role = AIA_ROLE[m[3]] || null;
            if ([m[4], m[5]].includes('DIMS')) role = 'dim'; else if ([m[4], m[5]].includes('PATT')) role = 'hatch'; else if ([m[4], m[5]].some(k => /^(TEXT|IDEN|NOTE|KEYN|NUMB)$/.test(k || ''))) role = 'text'; else if (m[4] === 'STRS') role = 'stair';
            return { std: 'AIA / US National CAD Standard', disc: m[1], discName: AIA_DISC[m[1]], role, text: AIA_DISC[m[1]] + ': ' + parts.join(', ') };
        }
        // BS 1192 / ISO 19650 (UK): Role-Classification-Presentation-Description, e.g. A-G25-M-Walls, A-Ss_25_10-M-Wall
        m = /^([A-Z])[-_]((?:[A-Z]{1,2}_?)?\d{2,5}(?:_\d{2}){0,3})[-_]([MDTHPGZ])(?:[-_](.+))?$/i.exec(raw);
        if (m) {
            const pres = { M: 'model graphics', D: 'dimensions', T: 'text', H: 'hatching', P: 'plot / page', G: 'grid', Z: 'other' }[m[3].toUpperCase()];
            const desc = (m[4] || '').replace(/[_-]+/g, ' ').trim();
            const role = m[3].toUpperCase() === 'D' ? 'dim' : m[3].toUpperCase() === 'T' ? 'text' : m[3].toUpperCase() === 'H' ? 'hatch' : m[3].toUpperCase() === 'G' ? 'axis' : null;
            return { std: 'BS 1192 / ISO 19650 (UK)', disc: m[1].toUpperCase(), discName: AIA_DISC[m[1].toUpperCase()] || '', role, desc, text: (AIA_DISC[m[1].toUpperCase()] || m[1]) + ': ' + (desc || 'class ' + m[2]) + ' – ' + pres };
        }
        // ISO 13567 with SfB element numbers: A-21----, A210__D_, E63
        m = /^([ASMPEFCL])[-_ ]?(\d{2})\d?(?:[-_ ]*([A-Z]))?[-_ ]*$/.exec(up) || /^([ASMPEFCL])[-_ ]?(\d{2})\d?[-_ ]+(.*)$/.exec(up);
        if (m && SFB[+m[2]]) {
            const pres = m[3] && m[3].length === 1 ? { D: 'dimensions', T: 'text', H: 'hatching', E: 'element graphics' }[m[3]] : '';
            return { std: 'ISO 13567 (SfB element numbers)', disc: m[1], discName: AIA_DISC[m[1]], role: pres === 'dimensions' ? 'dim' : pres === 'text' ? 'text' : pres === 'hatching' ? 'hatch' : SFB_ROLE[+m[2]] || null, text: AIA_DISC[m[1]] + ': ' + SFB[+m[2]] + (pres ? ' – ' + pres : '') };
        }
        // names in other languages
        const lo = fold(raw).toLowerCase();
        for (const [role, rx] of LAYER_WORDS) { const q = rx.exec(lo); if (q) return { std: 'Named in another language', disc: '', role, text: '“' + q[2] + '” = ' + ({ wall: 'walls', door: 'doors', window: 'windows', stair: 'stairs', furn: 'furniture and fittings', struct: 'structure', dim: 'dimensions', text: 'text', axis: 'grid / axes', hatch: 'hatching', roof: 'roof', elev: 'sections and elevations', note: 'sheet frame / title block' })[role] }; }
        const pt = term(raw, 'pipe') || term(raw);
        if (pt) return { std: 'Named in another language', disc: '', role: null, text: pt };
        return null;
    }
    function layerRole(name) { const i = layerInfo(name); return i && i.role ? i.role : null; }

    // ══ 4. Reinforcement call-outs of other standards ═══════════════════════
    const US_BAR = { 3: 10, 4: 13, 5: 16, 6: 19, 7: 22, 8: 25, 9: 29, 10: 32, 11: 36, 14: 43, 18: 57 };
    const SOFT_BAR = { 10: 10, 13: 13, 16: 16, 19: 19, 22: 22, 25: 25, 29: 29, 32: 32, 36: 36, 43: 43, 57: 57 };
    const CA_BAR = { 10: 10, 15: 16, 20: 20, 25: 25, 30: 29, 35: 36 };
    const METRIC = new Set([5, 6, 7, 8, 10, 12, 13, 14, 16, 18, 19, 20, 22, 24, 25, 28, 29, 32, 36, 40, 50]);
    const BAR_TYPE = {
        H: 'high-yield ribbed bar, grade B500 (BS 8666, UK)', T: 'high-yield bar (older British practice; "Tor" steel in India)', Y: 'high-yield bar (older British / South African / East African practice)',
        R: 'plain round mild-steel bar', N: 'normal-ductility deformed bar D500N (Australia / New Zealand)', D: 'deformed bar (Japan, Korea, Taiwan)', C: 'HRB400 ribbed bar (China)',
        '#': 'US bar size number (eighths of an inch)', M: 'Canadian metric bar size', 'Ø': 'bar diameter in mm'
    };
    const BAR_POS = { B1: 'bottom layer, outer bars', B2: 'bottom layer, second bars', T1: 'top layer, outer bars', T2: 'top layer, second bars', NF: 'near face', FF: 'far face', EF: 'each face', EW: 'each way', BW: 'both ways', 'T&B': 'top and bottom', ABR: 'alternate bars reversed', STG: 'staggered', ALT: 'alternate', BF: 'both faces' };
    const POS_RX = /\b(B1|B2|T1|T2|NF|FF|EF|EW|BW|T&B|ABR|STG|BF)\b/g;
    const inch = v => Math.round(v * 25.4);
    const SP = '(?:@|c\\/c|c\\.c\\.?|ctrs?\\.?|crs\\.?|o\\.?c\\.?|at)';
    /**
     * Bar call-outs of other standards rewritten the way the structural reader takes them ("Ø12 c/c 200", "4Ø20").
     * `notes` (optional array) receives what each call-out means. Text that needs no change is returned as it is.
     */
    function bar(text, notes) {
        let t = String(text || ''); if (t.length < 3 || t.length > 160) return t;
        // steel symbols of Chinese drawings and other diameter marks
        if (/%%13[0-3]/.test(t)) t = t.replace(/%%13[0-3]/g, 'Ø');
        if (!/[#@]|[HTYRNDC]\s*\d|Ø\s*\d|\dØ|\dM\b|TOR\b/i.test(t)) return t;
        const note = (raw, o) => { if (notes) notes.push(Object.assign({ raw: raw.trim() }, o)); };
        const pos = s => { const a = []; let m; POS_RX.lastIndex = 0; while ((m = POS_RX.exec(s))) a.push(BAR_POS[m[1]]); return a.join(', '); };
        const sp = (v, unit) => unit && /^("|''|in)/i.test(unit) ? inch(+v) : +v;
        // 1. British shape-code style: 12H16-01-150 B1 · 10T12-200 · 4T20-01
        t = t.replace(/(^|[^A-Za-z0-9Ø#.])(\d{1,3})\s*([HTYRN])\s*(\d{1,2})\s*-\s*(\d{1,3}[a-z]?)\s*-\s*(\d{2,3})(?!\d)((?:\s*(?:B1|B2|T1|T2|NF|FF|EF|EW|T&B|ABR|STG))*)/g, (m, pre, n, ty, d, mark, s, tail) => {
            if (!METRIC.has(+d)) return m;
            note(m.slice(pre.length), { kind: 'bar', std: 'BS 8666', n: +n, type: ty, d: +d, mark, s: +s, pos: pos(tail) });
            return pre + 'Ø' + d + ' c/c ' + s;
        });
        t = t.replace(/(^|[^A-Za-z0-9Ø#.])(\d{1,3})\s*([HTYRN])\s*(\d{1,2})\s*-\s*(\d{1,4})(?![\d.])((?:\s*(?:B1|B2|T1|T2|NF|FF|EF|EW|T&B|ABR|STG))*)/g, (m, pre, n, ty, d, v, tail) => {
            if (!METRIC.has(+d)) return m;
            const x = +v;
            if (x >= 50 && x <= 400) { note(m.slice(pre.length), { kind: 'bar', std: 'BS 8666', n: +n, type: ty, d: +d, s: x, pos: pos(tail) }); return pre + 'Ø' + d + ' c/c ' + x; }
            if (x > 400) { note(m.slice(pre.length), { kind: 'bar', std: 'British-style', n: +n, type: ty, d: +d, len: x }); return pre + n + 'Ø' + d + '-' + x; }
            note(m.slice(pre.length), { kind: 'bar', std: 'BS 8666', n: +n, type: ty, d: +d, mark: v, pos: pos(tail) });
            return pre + n + 'Ø' + d;
        });
        // 2. letter + diameter + spacing: H12@200 · T10-150 · Y12 c/c 200 · R8-150 · N12-200 · D13@200 · C8@200
        t = t.replace(new RegExp('(^|[^A-Za-z0-9Ø#.])([HTYRN])\\s*(\\d{1,2})\\s*(?:-|\\/|' + SP + ')\\s*(\\d{2,3})(?![\\d.])(?:\\s*(?:mm|cm)\\b)?', 'gi'), (m, pre, ty, d, s) => {
            if (!METRIC.has(+d) || +s < 40 || +s > 500) return m;
            note(m.slice(pre.length), { kind: 'bar', std: /N/i.test(ty) ? 'AS 3600 (Australia)' : 'British-style', type: ty.toUpperCase(), d: +d, s: +s });
            return pre + 'Ø' + d + ' c/c ' + s;
        });
        t = t.replace(/(^|[^A-Za-z0-9Ø#.])([DC])\s*(\d{1,2})\s*@\s*(\d{2,3})(?![\d.])/g, (m, pre, ty, d, s) => {
            if (!METRIC.has(+d)) return m;
            note(m.slice(pre.length), { kind: 'bar', std: ty === 'D' ? 'JIS / KS (Japan, Korea)' : 'GB 50010 (China)', type: ty, d: +d, s: +s });
            return pre + 'Ø' + d + ' c/c ' + s;
        });
        // 3. count + letter + diameter: 4T20 · 2H16 · 6-Y12 · 4-D19
        t = t.replace(/(^|[^A-Za-z0-9Ø#.])(\d{1,3})\s*-?\s*([HTYRN])\s*(\d{1,2})(?![\dA-Za-z])/g, (m, pre, n, ty, d) => {
            if (!METRIC.has(+d) || +n === 0) return m;
            note(m.slice(pre.length), { kind: 'bar', std: /N/.test(ty) ? 'AS 3600 (Australia)' : 'British-style', n: +n, type: ty, d: +d });
            return pre + n + 'Ø' + d;
        });
        t = t.replace(/(^|[^A-Za-z0-9Ø#.])(\d{1,3})\s*-\s*D\s*(\d{2})(?![\dA-Za-z])/g, (m, pre, n, d) => {
            if (!METRIC.has(+d)) return m;
            note(m.slice(pre.length), { kind: 'bar', std: 'JIS / KS (Japan, Korea)', n: +n, type: 'D', d: +d });
            return pre + n + 'Ø' + d;
        });
        // 4. US: #4 @ 12" O.C. · (4) #5 · 4-#6 · #13 @ 300 (soft metric)
        t = t.replace(/#\s*(\d{1,2})\s*(?:BARS?\s*)?(?:@|at)\s*(\d+(?:\.\d+)?)\s*("|''|in\.?|inch(?:es)?|mm)?\s*(?:o\.?\s*c\.?|c\/c|ctrs?\.?)?/gi, (m, no, s, unit) => {
            const metric = /mm/i.test(unit || '') || (!unit && +s > 40);
            const d = metric ? (SOFT_BAR[+no] || US_BAR[+no]) : US_BAR[+no]; if (!d) return m;
            const smm = metric ? +s : inch(+s);
            note(m, { kind: 'bar', std: metric ? 'ACI 318M (soft metric)' : 'ACI 318 (US customary)', type: '#', no: +no, d, s: smm, inch: metric ? null : +s });
            return 'Ø' + d + ' c/c ' + smm + ' ';
        });
        t = t.replace(/\(?(\d{1,3})\)?\s*-?\s*#\s*(\d{1,2})(?!\d)/g, (m, n, no) => {
            const d = US_BAR[+no]; if (!d) return m;
            note(m, { kind: 'bar', std: 'ACI 318 (US)', n: +n, type: '#', no: +no, d });
            return n + 'Ø' + d;
        });
        // 5. Canada: 15M @ 300 · 4-20M
        t = t.replace(/(^|[^A-Za-z0-9Ø.])(?:(\d{1,3})\s*-\s*)?(10|15|20|25|30|35)M\s*(?:@\s*(\d{2,3}))?(?![A-Za-z\d])/g, (m, pre, n, sz, s) => {
            if (!n && !s) return m;
            const d = CA_BAR[+sz];
            note(m.slice(pre.length), { kind: 'bar', std: 'CSA A23.3 (Canada)', n: n ? +n : null, type: 'M', no: +sz, d, s: s ? +s : null });
            return pre + (s ? 'Ø' + d + ' c/c ' + s : n + 'Ø' + d);
        });
        // 6. diameter written before the mark (India and others): 12Ø @ 150 c/c · 4-16Ø · 8 TOR @ 150 · 10 # @ 200
        t = t.replace(new RegExp('(^|[^\\d.Ø])(\\d{1,2})\\s*(?:Ø|TOR|#|mm\\s*(?:dia\\.?|Ø))\\s*(?:bars?\\s*)?' + SP + '\\s*(\\d{2,3})(?![\\d.])(?:\\s*(?:mm\\s*)?(?:c\\/c|o\\.?c\\.?|ctrs?\\.?))?', 'gi'), (m, pre, d, s) => {
            if (!METRIC.has(+d)) return m;
            note(m.slice(pre.length), { kind: 'bar', std: 'IS 456 style (diameter first)', type: 'Ø', d: +d, s: +s });
            return pre + 'Ø' + d + ' c/c ' + s;
        });
        t = t.replace(/(^|[^\d.Ø])(\d{1,3})\s*(?:nos?\.?|-)\s*(\d{1,2})\s*(?:Ø|TOR)(?!\s*\d)/gi, (m, pre, n, d) => {
            if (!METRIC.has(+d)) return m;
            note(m.slice(pre.length), { kind: 'bar', std: 'IS 456 style (diameter first)', n: +n, type: 'Ø', d: +d });
            return pre + n + 'Ø' + d;
        });
        // 7. spacing words of European drawings: Ø12 e=15 · Ø12 s=20cm · Ø10 alle 15 · Ø12 tous les 20 · Ø12 cada 20 · Ø12 o.c. 200 · Ø10-15 (cm)
        t = t.replace(/(Ø\s*\d{1,2})\s*(?:,\s*)?(?:[esa]\s*=\s*|alle\s+|tous\s+les\s+|chaque\s+|cada\s+|ogni\s+|c\.?\s*a\.?\s+|o\.?c\.?\s*|ctrs?\.?\s*|crs\.?\s*|esp\.?\s*=?\s*|pas\s*=?\s*|шаг\s*)(\d{1,3}(?:[.,]\d)?)\s*(cm|mm)?/gi, (m, dia, s, unit) => {
            const v = parseFloat(String(s).replace(',', '.')); if (!(v >= 5 && v <= 500)) return m;
            note(m, { kind: 'bar', std: 'European practice', type: 'Ø', d: +dia.replace(/\D/g, ''), s: v < 50 || /cm/i.test(unit || '') ? v * 10 : v });
            return dia + ' c/c ' + v;
        });
        t = t.replace(/(^|[^\d.A-Za-z])(Ø\s*\d{1,2})\s*-\s*(\d{1,2}(?:[.,]5)?)(?![\d.,])(?!\s*(?:pcs|nos?\b|x))/gi, (m, pre, dia, s) => {
            const v = parseFloat(String(s).replace(',', '.')); if (!(v >= 7.5 && v <= 40)) return m;
            note(m.slice(pre.length), { kind: 'bar', std: 'European practice (spacing in cm)', type: 'Ø', d: +dia.replace(/\D/g, ''), s: v * 10 });
            return pre + dia + ' c/c ' + v;
        });
        return t;
    }
    function barText(o) {
        const p = [];
        if (o.n) p.push(o.n + ' bar' + (o.n > 1 ? 's' : ''));
        p.push(o.type === '#' ? 'US size #' + o.no + ' = Ø' + o.d + ' mm' : o.type === 'M' ? o.no + 'M = Ø' + o.d + ' mm' : 'Ø' + o.d + ' mm');
        if (o.type && BAR_TYPE[o.type] && o.type !== 'Ø') p.push(BAR_TYPE[o.type]);
        if (o.mark) p.push('bar mark ' + o.mark);
        if (o.s) p.push('at ' + o.s + ' mm centres' + (o.inch ? ' (' + o.inch + ' in)' : ''));
        if (o.len) p.push('length ' + o.len);
        if (o.pos) p.push(o.pos);
        return p.join(', ') + (o.std ? ' – ' + o.std : '');
    }

    // ══ 5. Pipe sizes ════════════════════════════════════════════════════
    const FRAC = { '1/2': 15, '3/4': 20, '1': 25, '1 1/4': 32, '1 1/2': 40, '2': 50, '2 1/2': 65, '3': 80, '4': 100, '5': 125, '6': 150, '8': 200, '10': 250, '12': 300 };
    const fracKey = s => String(s).replace(/[-–]/g, ' ').replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').replace(/\s+/g, ' ').trim();
    const PIPE_WORD = '(?:PVC|U-?PVC|CPVC|PPR|PP-?R|HDPE|PE|GI|GS|CI|DI|CU|SS|CW|HW|DCW|DHW|CWS|HWS|HWR|SP|WP|VP|RWP|RWL|SVP|VTR|SOIL|WASTE|VENT|DRAIN|PIPE|SAN|STORM|SEWER)';
    /** DN and inch pipe sizes rewritten as Ø + nominal mm, the way the sanitary reader takes them. */
    function pipe(text, notes) {
        let t = String(text || ''); if (t.length < 2 || t.length > 120) return t;
        if (!/DN|NPS|NB|["”″]|''|\binch|[½¼¾]/i.test(t)) return t;
        const note = (raw, mm, how) => { if (notes) notes.push({ kind: 'pipe', raw: raw.trim(), d: mm, text: 'pipe nominal size ' + mm + ' mm (' + how + ')' }); };
        t = t.replace(/\b(?:DN|NB|N\.B\.?)\s*[-.]?\s*(\d{2,3})(?!\d)/gi, (m, d) => { note(m, +d, 'DN = nominal diameter'); return 'Ø' + d; });
        const F = '(\\d{1,2}\\s*[-–]?\\s*\\d\\/\\d|\\d\\/\\d|\\d{1,2}\\s*[½¼¾]|[½¼¾]|\\d{1,2})';
        const conv = (m, f) => { const mm = FRAC[fracKey(f)]; if (!mm) return null; note(m, mm, fracKey(f) + ' inch'); return 'Ø' + mm; };
        t = t.replace(new RegExp('(?:Ø|NPS|DIA\\.?)\\s*' + F + '\\s*(?:["”″]|\'\'|in\\b|inch(?:es)?\\b)', 'gi'), (m, f) => conv(m, f) || m);
        t = t.replace(new RegExp(F + '\\s*(?:["”″]|\'\'|inch(?:es)?\\b)\\s*(?:Ø|DIA\\.?)', 'gi'), (m, f) => conv(m, f) || m);
        t = t.replace(new RegExp('(^|[^\\d\'/])' + F + '\\s*(?:["”″]|\'\'|inch(?:es)?\\b)(\\s*' + PIPE_WORD + '\\b)', 'gi'), (m, pre, f, tail) => { const c = conv(m.slice(pre.length), f); return c ? pre + c + tail : m; });
        t = t.replace(new RegExp('(' + PIPE_WORD + '\\s+)' + F + '\\s*(?:["”″]|\'\'|inch(?:es)?\\b)', 'gi'), (m, head, f) => { const c = conv(m, f); return c ? head + c : m; });
        return t;
    }

    // ══ 6. Discipline of a drawing ═══════════════════════════════════════
    const DKEYS = ['st', 'ar', 'sn', 'el', 'me', 'fp', 'cv'];
    const DNAME = { st: 'Structural', ar: 'Architectural', sn: 'Sanitary / plumbing', el: 'Electrical', me: 'Mechanical (HVAC)', fp: 'Fire protection', cv: 'Civil / site' };
    const SHEET = { S: 'st', A: 'ar', P: 'sn', E: 'el', M: 'me', H: 'me', F: 'fp', FP: 'fp', FA: 'fp', C: 'cv', L: 'cv' };
    const FILE_WORD = {
        st: /STRUCT|ESTRUCT|STRUTT|ESTRUT|TRAGWERK|STATIK|BEWEHR|FERRAILL|BETON ARME|\bRC\b/,
        ar: /ARCHIT|ARQUIT|ENTWURF|GRUNDRISS/,
        sn: /PLUMB|PLOMB|SANIT|FONTAN|HIDRO|IDRAUL|DRAIN|SEWER|WATER SUPP/,
        el: /ELEC|ELEK|ELET|LIGHTING|POWER|ECLAIR/,
        me: /MECH|HVAC|\bAC\b|AIR ?CON|VENTIL|CLIMA|KLIMA|DUCT|HEATING|CHILLER/,
        fp: /FIRE|SPRINK|INCEND|BRAND/,
        cv: /CIVIL|SITE|SURVEY|TOPO|ROAD|GRADING|LANDSCAP/
    };
    const TXT2 = {
        me: /\bHVAC\b|AIR[- ]CONDITION|\bDUCT(?:WORK)?\b|\bAHU\b|\bFCU\b|\bVRF\b|\bVRV\b|CHILLED WATER|\bDIFFUSER\b|SUPPLY AIR|RETURN AIR|EXHAUST FAN|\bCFM\b|\bVAV\b|VENTILATION (?:LAYOUT|PLAN)|MECHANICAL (?:LAYOUT|PLAN|VENTILATION)/i,
        fp: /SPRINKLER|FIRE (?:FIGHTING|PROTECTION|ALARM|HOSE|HYDRANT|PUMP)|\bFHC\b|\bFHR\b|\bFACP\b|SMOKE DETECTOR|HOSE REEL|\bFDC\b/i,
        cv: /SITE PLAN|CONTOUR|ROAD (?:LAYOUT|PROFILE|SECTION)|\bCHAINAGE\b|SETTING OUT|GRADING PLAN|TOPOGRAPH|BENCH MARK|\bINVERT LEVEL\b|PROPERTY LINE|BOUNDARY/i
    };
    function eachText(d, fn) {
        const run = list => { for (const e of list || []) if ((e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTRIB' || e.type === 'DIMENSION') && e.text) fn(e); };
        run(d.entities); for (const b of Object.values(d.blocks || {})) run(b.entities);
        for (const l of Object.values(d.layouts || {})) if (l && l.entities) run(l.entities);
    }
    const cleanText = s => String(s || '').replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\\[A-Za-z][^;]*;|[{}]/g, '').replace(/%%[cC]/g, 'Ø').replace(/%%[uUoO]/g, '').replace(/\s+/g, ' ').trim();
    /** Extra evidence for the discipline: sheet number in the file name, standard layer prefixes, HVAC / fire / civil words. */
    function discipline(d, name) {
        const sc = { st: 0, ar: 0, sn: 0, el: 0, me: 0, fp: 0, cv: 0 }, why = { st: [], ar: [], sn: [], el: [], me: [], fp: [], cv: [] };
        const nm = fold(String(name || '').replace(/\.(dwg|dxf)$/i, '')).toUpperCase();
        const sh = /(?:^|[\s_(\[-])(FP|FA|[ASPEMHFCL])[-_ ]?(\d{3,4}|\d{1,2}\.\d{1,2}|\d-\d{2,3})(?!\d)/.exec(nm);
        if (sh && SHEET[sh[1]]) { sc[SHEET[sh[1]]] += 30; why[SHEET[sh[1]]].push('sheet number ' + sh[0].trim()); }
        for (const k of DKEYS) if (FILE_WORD[k].test(nm)) { sc[k] += 25; why[k].push('file name'); }
        const cnt = {}; let std = 0;
        for (const l of Object.keys(d.layers || {})) { const i = layerInfo(l); if (i && i.disc && /AIA|1192|13567/.test(i.std)) { cnt[i.disc] = (cnt[i.disc] || 0) + 1; std++; } }
        const map = { S: 'st', A: 'ar', I: 'ar', P: 'sn', E: 'el', T: 'el', M: 'me', F: 'fp', C: 'cv', L: 'cv', V: 'cv' };
        for (const [k, n] of Object.entries(cnt)) { const tr = map[k]; if (!tr) continue; const w = Math.round(Math.min(tr === 'ar' ? 10 : 25, n * (tr === 'ar' ? 1 : 3)) * Math.min(1, 1.5 * n / std)); if (!w) continue; sc[tr] += w; why[tr].push(n + ' standard layer(s) ' + k + '-…'); }
        const seen = new Set(), hit = { me: 0, fp: 0, cv: 0 };
        eachText(d, e => { const t = cleanText(e.text); if (t.length < 3 || t.length > 160 || seen.has(t)) return; seen.add(t); const w = words(t); for (const k of ['me', 'fp', 'cv']) if (TXT2[k].test(w)) hit[k]++; });
        for (const k of ['me', 'fp', 'cv']) if (hit[k]) { sc[k] += Math.min(40, hit[k] * (k === 'cv' ? 4 : 6)); why[k].push(hit[k] + ' label(s)'); }
        return { scores: sc, why, name: DNAME, stdLayers: std };
    }

    // ══ 7. Units ═════════════════════════════════════════════════════════
    /** Inch / foot drawings, from feet-inch texts or feet-inch file units. null = metric. */
    function unitsOf(d) {
        const h = (d && d.header) || {};
        let ftIn = 0, n = 0;
        if (d) eachText(d, e => { if (n > 4000) return; n++; if (/\d+'\s*-?\s*\d+(?:\s+\d+\/\d+)?\s*(?:"|'')|\d+\s+\d+\/\d+\s*"/.test(String(e.text))) ftIn++; });
        // $INSUNITS alone is not proof: metric drawings started from the default template also say "inches"
        const archUnits = h.lunits === 4 || h.lunits === 3;
        if (ftIn < 3 && !archUnits) return null;
        const how = ftIn >= 3 ? ftIn + ' feet-inch dimensions' : 'file set to feet-inch units';
        if (h.insunits === 2 && !archUnits) return { k: 0.3048, name: 'ft', how: 'drawing in feet (' + how + ')' };
        return { k: 0.0254, name: 'in', how: 'drawing in inches (' + how + ')' };
    }
    /** 10'-6" · 10' 6 1/2" · 6" → metres (null when the text is not a feet-inch length). */
    function feetInch(s) {
        const m = /^\s*(?:(\d+)\s*'\s*-?\s*)?(?:(\d+)(?:\s+(\d+)\/(\d+))?|(\d+)\/(\d+))?\s*(?:"|'')?\s*$/.exec(String(s || ''));
        if (!m || (!m[1] && !/"|''/.test(s))) return null;
        const inches = (+m[1] || 0) * 12 + (+m[2] || 0) + (m[3] ? +m[3] / +m[4] : 0) + (m[5] ? +m[5] / +m[6] : 0);
        return inches ? inches * 0.0254 : null;
    }

    // ══ 8. Notation decoder ══════════════════════════════════════════════
    const STEEL_SEC = { IPE: 'European I-beam (IPE)', IPN: 'European standard I-beam', HEA: 'European wide-flange column, light (HEA)', HEB: 'European wide-flange column (HEB)', HEM: 'European wide-flange column, heavy', UPN: 'European channel', UPE: 'European parallel-flange channel', UB: 'British universal beam', UC: 'British universal column', PFC: 'British parallel-flange channel', RSJ: 'rolled steel joist', RHS: 'rectangular hollow section', SHS: 'square hollow section', CHS: 'circular hollow section', W: 'US wide-flange section (depth in × lb/ft)', HSS: 'US hollow structural section', ISMB: 'Indian medium-weight beam', ISMC: 'Indian channel', ISA: 'Indian angle', UA: 'unequal angle', EA: 'equal angle' };
    /** Plain-language meaning of the notations in one text: [{ kind, raw, text }] */
    function decode(text) {
        const out = [], t0 = cleanText(text).replace(/[⌀∅Φφø]/g, 'Ø');
        if (!t0 || t0.length > 200) return out;
        const push = (kind, raw, txt) => { if (!out.some(o => o.raw === raw && o.kind === kind)) out.push({ kind, raw: String(raw).trim(), text: txt }); };
        let m;
        // bars
        const notes = []; bar(t0, notes); for (const n of notes) { push('bar', n.raw, barText(n)); out[out.length - 1].std = n.std; }
        const R1 = /(\d{1,3})\s*Ø\s*(\d{1,2})(?:\s*(?:-|L\s*=?)\s*(\d{3,5}))?/g;
        while ((m = R1.exec(t0))) if (METRIC.has(+m[2])) push('bar', m[0], m[1] + ' bar' + (+m[1] > 1 ? 's' : '') + ', Ø' + m[2] + ' mm' + (m[3] ? ', each ' + m[3] + ' long' : ''));
        const R2 = /Ø\s*(\d{1,2})\s*(?:c\/c|c-c|cc|@|\/)\s*=?\s*(\d{2,3}(?:\.\d)?)/gi;
        while ((m = R2.exec(t0))) if (METRIC.has(+m[1])) push('bar', m[0], 'Ø' + m[1] + ' mm bars at ' + (+m[2] < 50 ? +m[2] * 10 : +m[2]) + ' mm centres');
        // concrete
        if ((m = /\bC\s*-?\s*(\d{2})\s*\/\s*(\d{2})\b/.exec(t0))) push('concrete', m[0], 'concrete class C' + m[1] + '/' + m[2] + ' (Eurocode 2): cylinder strength ' + m[1] + ' MPa, cube strength ' + m[2] + ' MPa');
        else if ((m = /\bC\s*-?\s*(15|20|25|30|35|37|40|45|50|55|60)\b(?!\s*[x×*@\/])/.exec(t0)) && /CONC|GRADE|CLASS|C-\d|\bC\d{2}\b/i.test(t0)) push('concrete', m[0], 'concrete grade C' + m[1] + ': characteristic strength ' + m[1] + ' MPa (cube strength in Ethiopian, British and Chinese practice; cylinder strength in Australian)');
        if ((m = /\bM\s*-?\s*(10|15|20|25|30|35|40|45|50)\b/.exec(t0)) && /CONC|GRADE|MIX|PCC|RCC/i.test(t0)) push('concrete', m[0], 'concrete grade M' + m[1] + ' (IS 456, India): cube strength ' + m[1] + ' MPa');
        if ((m = /\bB\s*-?\s*(15|20|22\.5|25|30|35|40|45)\b/.exec(t0)) && /BETON|CONC|КЛАСС|CLASS/i.test(t0)) push('concrete', m[0], 'concrete class B' + m[1] + ' (Russian SP / older DIN): cube strength ' + m[1] + ' MPa');
        if ((m = /\bK\s*-?\s*(175|200|225|250|275|300|350|400|450|500)\b/.exec(t0))) push('concrete', m[0], 'concrete K-' + m[1] + ' (Indonesia): cube strength ' + m[1] + ' kg/cm² ≈ ' + Math.round(+m[1] * 0.0981) + ' MPa');
        if ((m = /f\s*'?\s*c\s*'?\s*=?\s*(\d[\d,]*)\s*(psi|ksi|MPa)/i.exec(t0))) { const v = +m[1].replace(/,/g, ''), mp = /psi/i.test(m[2]) ? v * 0.006895 : /ksi/i.test(m[2]) ? v * 6.895 : v; push('concrete', m[0], "specified cylinder strength f'c = " + m[1] + ' ' + m[2] + (/MPa/i.test(m[2]) ? '' : ' ≈ ' + Math.round(mp) + ' MPa') + ' (ACI 318)'); }
        // steel
        if ((m = /\bS\s*-?\s*(235|275|300|355|400|420|460|500)\b/.exec(t0))) push('steel', m[0], (+m[1] >= 400 && !/235|275|355/.test(m[1]) ? 'reinforcing or structural steel' : 'structural steel') + ' with yield strength ' + m[1] + ' MPa');
        if ((m = /\bB\s*(500|450|420|550)\s*([ABC])?\b/.exec(t0))) push('steel', m[0], 'reinforcing steel, yield strength ' + m[1] + ' MPa' + (m[2] ? ', ductility class ' + m[2] : '') + ' (EN 10080 / Eurocode 2)');
        if ((m = /\bFe\s*-?\s*(250|415|500|550|600)\s*D?\b/.exec(t0))) push('steel', m[0], 'reinforcing steel Fe ' + m[1] + ' (IS 1786, India): yield strength ' + m[1] + ' MPa');
        if ((m = /\bHRB\s*(335|400|500|600)\b|\bHPB\s*(235|300)\b/.exec(t0))) push('steel', m[0], (m[1] ? 'hot-rolled ribbed bar' : 'hot-rolled plain bar') + ', yield strength ' + (m[1] || m[2]) + ' MPa (GB 1499, China)');
        if ((m = /\bGR(?:ADE)?\.?\s*(40|60|75|80)\b/i.exec(t0))) push('steel', m[0], 'reinforcing steel Grade ' + m[1] + ' (ASTM A615): yield strength ' + m[1] + ' ksi ≈ ' + Math.round(+m[1] * 6.895 / 10) * 10 + ' MPa');
        if ((m = /\bGR(?:ADE)?\.?\s*(250|300|460|500)\s*[BN]?\b/i.exec(t0))) push('steel', m[0], 'reinforcing steel with yield strength ' + m[1] + ' MPa');
        if ((m = /f\s*y\s*k?\s*=\s*(\d[\d,]*)\s*(psi|ksi|MPa|N\/mm2?)/i.exec(t0))) push('steel', m[0], 'steel yield strength ' + m[1] + ' ' + m[2]);
        if ((m = /\b(IPE|IPN|HEA|HEB|HEM|UPN|UPE|ISMB|ISMC|HSS)\s*-?\s*(\d{2,4})\b/.exec(t0)) || (m = /\b(UB|UC|PFC|RHS|SHS|CHS)\s*(\d{2,4}(?:\.\d)?\s*[xX×]\s*\d{2,4}(?:\.\d)?(?:\s*[xX×]\s*\d{1,3}(?:\.\d)?)?)/.exec(t0)) || (m = /\b(W)\s?(\d{1,2}\s*[xX×]\s*\d{2,3})\b/.exec(t0))) push('steel', m[0], STEEL_SEC[m[1]] + ' ' + m[2]);
        // pipes
        const pn = []; pipe(t0, pn); for (const n of pn) push('pipe', n.raw, n.text);
        if ((m = /\bPN\s*-?\s*(4|6|10|12\.5|16|20|25)\b/.exec(t0))) push('pipe', m[0], 'pressure rating PN ' + m[1] + ': working pressure ' + m[1] + ' bar');
        if ((m = /\bSDR\s*-?\s*(\d{1,2}(?:\.\d)?)\b/.exec(t0))) push('pipe', m[0], 'SDR ' + m[1] + ': pipe outside diameter ÷ wall thickness = ' + m[1]);
        if ((m = /\bSCH(?:EDULE)?\.?\s*(40|80|10|20|160)\b/i.exec(t0))) push('pipe', m[0], 'pipe schedule ' + m[1] + ' (wall thickness series, ASME B36.10)');
        if ((m = /\bI\.?L\.?\s*=?\s*([+-]?\d+\.\d+)/.exec(t0))) push('pipe', m[0], 'invert level ' + m[1] + ' – level of the inside bottom of the pipe');
        // cables and protective devices
        if ((m = /(?:^|[^\d.xX×])(([1-7])\s*[xX×]\s*(\d{1,3}(?:[.,]\d)?)\s*(?:\+\s*(\d{1,3}(?:[.,]\d)?))?\s*(?:mm2|mm²|sq\.?\s*mm|mm\b))/.exec(t0)) && +m[3].replace(',', '.') <= 630 && !/[xX×]\s*\d+\s*[xX×]/.test(t0)) push('cable', m[1], m[2] + ' conductors of ' + m[3] + ' mm²' + (m[4] ? ' plus one of ' + m[4] + ' mm²' : '') + ' (IEC sizes)');
        if ((m = /(\d)\s*C(?:ORE)?\s*[xX×,]?\s*(\d{1,3}(?:\.\d)?)\s*(?:mm2|mm²|sq\.?\s*mm)/i.exec(t0))) push('cable', m[0], m[1] + '-core cable, ' + m[2] + ' mm² per core');
        if ((m = /(\d+)\s*#\s*(\d{1,2}|\d\/0)\s*(?:AWG)?(?:\s*(?:,|\+|&)\s*(?:1\s*)?#\s*(\d{1,2})\s*G(?:ND)?)?/.exec(t0)) && /AWG|THHN|THW|EMT|\bC\b|CONDUIT|GND|\d\s*#\s*\d+\s*,/i.test(t0)) { const AWG = { 14: 2.1, 12: 3.3, 10: 5.3, 8: 8.4, 6: 13.3, 4: 21.2, 3: 26.7, 2: 33.6, 1: 42.4, '1/0': 53.5, '2/0': 67.4, '3/0': 85, '4/0': 107 }; push('cable', m[0], m[1] + ' conductors of AWG ' + m[2] + (AWG[m[2]] ? ' (≈ ' + AWG[m[2]] + ' mm²)' : '') + (m[3] ? ' plus AWG ' + m[3] + ' earth' : '') + ' (US)'); }
        if (/\bNYY\b|\bNYM\b|\bNYA\b|\bH07V\b|\bXLPE\b|\bSWA\b|\bTHHN\b/.test(t0)) { const c = /\b(NYY|NYM|NYA|H07V|XLPE|SWA|THHN)\b/.exec(t0)[1]; push('cable', c, { NYY: 'PVC insulated and sheathed power cable (VDE)', NYM: 'PVC sheathed installation cable (VDE)', NYA: 'single-core PVC insulated wire (VDE)', H07V: 'single-core PVC wire 450/750 V (harmonised European code)', XLPE: 'cross-linked polyethylene insulation', SWA: 'steel wire armoured cable', THHN: 'US building wire, thermoplastic insulation, nylon jacket' }[c]); }
        if ((m = /\b(\d{1,4})\s*A\s*,?\s*(SP|DP|TP|SPN|TPN|4P|3P|2P|1P)\b/.exec(t0)) || (m = /\b(SP|DP|TP|SPN|TPN|[1-4]P)\s*,?\s*(\d{1,4})\s*A\b/.exec(t0))) { const a = /^\d/.test(m[1]) ? m[1] : m[2], p = /^\d/.test(m[1]) ? m[2] : m[1]; push('cable', m[0], a + ' A breaker / switch, ' + ({ SP: 'single pole', '1P': 'single pole', DP: 'double pole', '2P': 'double pole', TP: 'three pole', '3P': 'three pole', SPN: 'single pole and neutral', TPN: 'three pole and neutral', '4P': 'four pole' })[p]); }
        if ((m = /\b([BCD])\s?(6|10|16|20|25|32|40|50|63)\s*A?\b/.exec(t0)) && /MCB|BREAKER|CIRCUIT|\bDB\b|CKT/i.test(t0)) push('cable', m[0], m[2] + ' A miniature circuit breaker, trip curve ' + m[1] + ' (IEC 60898)');
        if ((m = /\bIP\s?(\d)(\d)\b/.exec(t0))) push('cable', m[0], 'enclosure protection IP' + m[1] + m[2] + ': solids ' + m[1] + ' of 6, water ' + m[2] + ' of 9 (IEC 60529)');
        // levels, scales, slopes, sizes
        if ((m = /(?:^|\s)([+\-±]\s*\d{1,3}[.,]\d{2,3})\s*m?\b/.exec(t0)) && t0.length < 40) push('level', m[1], 'level ' + m[1].replace(/\s/g, '') + ' m relative to the project zero (usually the finished ground-floor level)');
        if ((m = /\bEL(?:EV)?\.?\s*(\d+'\s*-?\s*\d+(?:\s*\d+\/\d+)?")/i.exec(t0))) { const v = feetInch(m[1]); push('level', m[0], 'elevation ' + m[1] + (v ? ' = ' + v.toFixed(3) + ' m' : '') + ' (US practice: ground floor often set at 100\'-0")'); }
        if ((m = /\b1\s*[:/]\s*(\d{1,4})\b(?!\s*["'])/.exec(t0)) &&/SCALE|SC\.|ECH|M\s*1|^\s*1\s*[:/]/i.test(t0)) push('scale', m[0], 'scale 1:' + m[1] + ' – 1 cm on paper is ' + (+m[1] / 100) + ' m in reality');
        if ((m = /(\d+(?:\/\d+)?)\s*"\s*=\s*1'\s*-?\s*0?"?/.exec(t0))) { const f = m[1].split('/'), v = f.length === 2 ? +f[0] / +f[1] : +f[0]; push('scale', m[0], 'US scale ' + m[1] + ' inch to the foot = 1:' + Math.round(12 / v)); }
        if (/\bN\.?T\.?S\.?\b/.test(t0)) push('scale', 'NTS', 'not to scale – do not measure from this view');
        if ((m = /(?:SLOPE|FALL|PENTE|GEFALLE|PENDIENTE|S\s*=|i\s*=)\s*(\d+(?:[.,]\d+)?)\s*%/i.exec(t0))) push('slope', m[0], 'slope ' + m[1] + ' % = ' + m[1] + ' cm fall per metre');
        if ((m = /(?:SLOPE|FALL)\s*1\s*[:/]\s*(\d{1,3})\b/i.exec(t0))) push('slope', m[0], 'slope 1 in ' + m[1] + ' = ' + (100 / +m[1]).toFixed(2) + ' %');
        if ((m = /(\d+'\s*-\s*\d+(?:\s+\d+\/\d+)?")/.exec(t0)) && !out.some(o => o.kind === 'level' || o.kind === 'scale')) { const v = feetInch(m[1]); if (v) push('size', m[1], m[1] + ' = ' + v.toFixed(3) + ' m'); }
        if ((m = /(\d{1,2})\s*"\s*[xX×]\s*(\d{1,2})\s*"/.exec(t0))) push('size', m[0], m[1] + ' × ' + m[2] + ' inches = ' + inch(+m[1]) + ' × ' + inch(+m[2]) + ' mm');
        if ((m = /\b(\d{1,3})\s*mm\s*(?:CLEAR\s*)?COVER|COVER\s*=?\s*(\d{1,3})\s*(?:mm)?/i.exec(t0))) push('bar', m[0], 'concrete cover ' + (m[1] || m[2]) + ' mm – clear distance from the bar to the concrete face');
        if ((m = /\bLAP\s*(?:LENGTH)?\s*=?\s*(\d{2})\s*(?:Ø|d|D|DIA)/i.exec(t0))) push('bar', m[0], 'lap length ' + m[1] + ' bar diameters (Ø16 → ' + (+m[1] * 16) + ' mm)');
        if ((m = /\b(SL|RL|F)\s?(\d{2,3})\b/.exec(t0)) && /MESH|FABRIC|\bSL\d|\bRL\d/.test(t0)) push('bar', m[0], 'Australian reinforcing mesh ' + m[1] + m[2] + (m[1] === 'SL' ? ' (square mesh)' : m[1] === 'RL' ? ' (rectangular mesh)' : ''));
        if ((m = /\b([ABCD])\s?(98|142|193|252|283|385|393|503|785|1131)\b/.exec(t0))) push('bar', m[0], 'British fabric (mesh) ' + m[1] + m[2] + ': ' + m[2] + ' mm² of steel per metre width' + (m[1] === 'A' ? ', square mesh' : m[1] === 'B' ? ', structural mesh' : m[1] === 'C' ? ', long mesh' : ', wrapping mesh') + ' (BS 4483)');
        return out;
    }

    // ══ 9. Everything in one drawing ══════════════════════════════════════
    function explain(d, name, opts) {
        opts = opts || {};
        const uniq = new Map(); let total = 0;
        const place = (list, space) => { for (const e of list || []) if ((e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTRIB') && e.text) { const t = cleanText(e.text); if (t.length < 1 || t.length > 200) continue; total++; const u = uniq.get(t); if (u) u.n++; else uniq.set(t, { t, n: 1, x: e.x || 0, y: e.y || 0, h: e.height || 2.5, space: e.space || 'model' }); } };
        place(d.entities);
        const inBlocks = new Map();
        for (const b of Object.values(d.blocks || {})) for (const e of b.entities || []) if ((e.type === 'TEXT' || e.type === 'MTEXT') && e.text) { const t = cleanText(e.text); if (t.length < 1 || t.length > 200 || uniq.has(t)) continue; const u = inBlocks.get(t); if (u) u.n++; else inBlocks.set(t, { t, n: 1 }); }
        const all = [...uniq.values(), ...inBlocks.values()];
        // discipline
        const dz = discipline(d, name);
        let cls = null;
        if (global.ProjectBoq && opts.classify !== false) { try { cls = global.ProjectBoq.classify(d, name); } catch (e) { cls = null; } }
        const sc = Object.assign({}, dz.scores); if (cls) for (const k of ['st', 'ar', 'sn', 'el']) sc[k] = Math.max(sc[k], cls.scores[k] || 0);
        let best = null; for (const k of DKEYS) if (sc[k] > 0 && (!best || sc[k] > sc[best])) best = k;
        const dLetter = { st: 'S', ar: 'A', sn: 'P', el: 'E', me: 'M', fp: 'F', cv: 'C' }[best] || 'G';
        // layers
        const layers = [], stdCount = {};
        for (const l of Object.keys(d.layers || {})) { const i = layerInfo(l); if (i) { layers.push({ name: l, std: i.std, text: i.text }); stdCount[i.std] = (stdCount[i.std] || 0) + 1; } }
        const nLayers = Object.keys(d.layers || {}).length;
        // abbreviations, notations, foreign words
        const ab = new Map(), notes = new Map(), foreign = new Map(), barStd = {};
        for (const u of all) {
            const dec = decode(u.t);
            for (const o of dec) { const k = o.kind + '|' + o.raw; const q = notes.get(k); if (q) q.n += u.n; else notes.set(k, Object.assign({ n: u.n, at: u.x !== undefined ? u : null }, o)); if (o.kind === 'bar' && o.std) barStd[o.std] = (barStd[o.std] || 0) + u.n; }
            const w = words(u.t, { levels: true });
            if (w !== u.t && !foreign.has(u.t) && foreign.size < 60) foreign.set(u.t, { raw: u.t, text: w, n: u.n, at: u.x !== undefined ? u : null });
            const up = u.t;
            const rx = /[A-Za-z][A-Za-z0-9.&\/']*[A-Za-z0-9.]|[A-Z]{2,}/g; let m;
            while ((m = rx.exec(up))) {
                let tok = m[0].replace(/[.,]+$/, s => /\./.test(m[0].slice(0, -s.length)) ? '.' : '');
                if (tok.length > 9 || tok !== tok.toUpperCase()) continue;
                const dotted = /[.\/&]/.test(tok);
                let key = keyA(tok);
                if (!ABBR_KEY[key]) { const k2 = key.replace(/[-\d']+$/, ''); if (k2.length >= 2 && ABBR_KEY[k2] && /\d/.test(key)) key = k2; else continue; }
                if (key.length < 2 || (NEVER.has(key) && !/[.\/&]./.test(tok)) || (PLAIN.has(key) && !dotted && !(up.length <= 8))) continue;
                const a = abbr(key, dLetter), q = ab.get(key);
                if (q) q.n += u.n; else ab.set(key, { a: a.a, text: a.text, d: a.means[0].d, n: u.n, sample: u.t.slice(0, 60), at: u.x !== undefined ? u : null });
            }
        }
        // standard facts
        const facts = [];
        facts.push({ k: 'Discipline', v: best ? DNAME[best] : 'not recognised', sub: best ? (cls && cls.best === best ? cls.why : (dz.why[best] || []).join(', ')) : '' });
        const others = DKEYS.filter(k => k !== best && sc[k] >= 0.5 * (sc[best] || 1) && sc[k] >= 15);
        if (others.length) facts.push({ k: 'Also shows', v: others.map(k => DNAME[k]).join(', '), sub: 'the same file carries more than one discipline' });
        const topStd = Object.entries(stdCount).sort((a, b) => b[1] - a[1])[0];
        facts.push({ k: 'Layer naming', v: topStd && topStd[1] >= Math.max(3, nLayers * 0.15) ? topStd[0] : 'office’s own names', sub: layers.length + ' of ' + nLayers + ' layer names understood' });
        const imp = unitsOf(d), h = d.header || {};
        facts.push({ k: 'Units', v: imp ? (imp.name === 'ft' ? 'feet' : 'inches (feet-inch dimensions)') : 'metric', sub: imp ? imp.how : (h.insunits === 4 ? 'file units are millimetres' : h.insunits === 5 ? 'file units are centimetres' : h.insunits === 6 ? 'file units are metres' : 'mm, cm or m – worked out by each take-off from door sizes and dimensions') });
        const bs = Object.entries(barStd).sort((a, b) => b[1] - a[1])[0];
        if (bs) facts.push({ k: 'Bar call-outs', v: bs[0], sub: bs[1] + ' label(s) – read as Ø and spacing in mm' });
        else if ([...notes.values()].some(o => o.kind === 'bar')) facts.push({ k: 'Bar call-outs', v: 'Ø diameter with c/c spacing', sub: 'Ethiopian / European practice' });
        const lang = foreign.size ? language([...foreign.keys()].join(' ')) : '';
        if (lang) facts.push({ k: 'Language', v: lang, sub: foreign.size + ' title(s) / label(s) read in English for the take-off' });
        const scales = [...notes.values()].filter(o => o.kind === 'scale' && /^scale 1:/.test(o.text)).map(o => o.text.split(' – ')[0].replace('scale ', ''));
        if (scales.length) facts.push({ k: 'Scales', v: [...new Set(scales)].slice(0, 6).join(', '), sub: '' });
        const kindOrder = { bar: 0, concrete: 1, steel: 2, pipe: 3, cable: 4, level: 5, scale: 6, slope: 7, size: 8 };
        return {
            name, best, bestName: best ? DNAME[best] : '', scores: sc, facts, texts: total,
            abbr: [...ab.values()].sort((a, b) => b.n - a.n),
            notes: [...notes.values()].sort((a, b) => (kindOrder[a.kind] - kindOrder[b.kind]) || b.n - a.n),
            foreign: [...foreign.values()],
            layers: layers.sort((a, b) => a.name.localeCompare(b.name)), layerTotal: nLayers
        };
    }
    function language(s) {
        const f = fold(s).toUpperCase(), n = rx => (f.match(rx) || []).length;
        const sc = { French: n(/\b(ETAGE|REZ|CHAUSSEE|POUTRE|POTEAU|DALLE|COUPE|FERRAILLAGE|ECHELLE|CUISINE|CHAMBRE|SEJOUR|EAUX|PRISE)\b/g), German: n(/\b(GESCHOSS|ERDGESCHOSS|OBERGESCHOSS|GRUNDRISS|SCHNITT|BEWEHRUNG|STUTZE|DECKE|MASSSTAB|ANSICHT|KUCHE|ZIMMER|BAD)\b|GESCHOSS/g), Spanish: n(/\b(PLANTA BAJA|PISO|CIMENTACION|ZAPATA|VIGA|LOSA|COLUMNA|ESCALA|COCINA|BANO|DORMITORIO|CORTE|FACHADA)\b/g), Portuguese: n(/\b(TERREO|PAVIMENTO|ANDAR|FUNDACAO|SAPATA|LAJE|PILAR|COZINHA|BANHEIRO|ESGOTO|COBERTURA)\b/g), Italian: n(/\b(PIANO|PIANTA|FONDAZIONI|PLINTO|TRAVE|PILASTRO|SOLAIO|SEZIONE|PROSPETTO|CUCINA|BAGNO|STAFFE)\b/g), Turkish: n(/\b(KAT|TEMEL|KIRIS|KOLON|DOSEME|KESIT|MUTFAK|BANYO|OLCEK)\b/g) };
        const b = Object.entries(sc).sort((a, c) => c[1] - a[1])[0];
        return b && b[1] ? b[0] : '';
    }

    // ══ 10. Reference: symbols, notation, standards ═══════════════════════
    // SVG bodies on a 48 × 48 field, drawn with stroke = currentColor
    const SYMBOLS = [
        // architectural
        ['A', 'Door, single swing', 'Leaf drawn open at 90° with its swing arc', '<path d="M8 40h6M34 40h6M14 40V14M14 14a26 26 0 0 1 26 26" /><path d="M8 37v6M40 37v6"/>'],
        ['A', 'Door, double swing', 'Two leaves, each with its arc', '<path d="M6 40h4M38 40h4M10 40V26a14 14 0 0 1 14 14M38 40V26a14 14 0 0 0-14 14"/>'],
        ['A', 'Sliding door', 'Leaf drawn beside the wall with an arrow', '<path d="M6 30h10M32 30h10M16 26h18M22 21h10l-3-3M32 21l-3 3"/>'],
        ['A', 'Window', 'Wall lines with the glass line between', '<path d="M6 20h36M6 28h36M6 20v8M42 20v8M6 24h36"/>'],
        ['A', 'Section mark', 'Cut line; arrow shows viewing direction; top = section name, bottom = sheet', '<circle cx="14" cy="24" r="9"/><path d="M5 24h18M23 24h20M14 15v-8l-4 6M14 7l4 6"/><text x="14" y="22" font-size="7" text-anchor="middle" stroke="none" fill="currentColor">A</text>'],
        ['A', 'Elevation mark', 'Triangle points at the wall being shown', '<circle cx="24" cy="26" r="9"/><path d="M15 26l9-18 9 18" fill="none"/>'],
        ['A', 'Detail mark', 'Circle or box around the area, tag gives detail number and sheet', '<circle cx="18" cy="26" r="11" stroke-dasharray="3 2"/><circle cx="38" cy="12" r="7"/><path d="M26 18l7-3"/>'],
        ['A', 'Grid bubble', 'Numbers one way, letters the other; I and O are skipped', '<circle cx="24" cy="12" r="8"/><path d="M24 20v24" stroke-dasharray="8 2 2 2"/><text x="24" y="15" font-size="8" text-anchor="middle" stroke="none" fill="currentColor">A</text>'],
        ['A', 'Level mark', 'Height of a floor or surface above the project zero', '<path d="M6 30h36M16 30l6-10 6 10"/><text x="34" y="18" font-size="7" text-anchor="middle" stroke="none" fill="currentColor">+3.20</text>'],
        ['A', 'North arrow', 'Shows true or project north on plans', '<circle cx="24" cy="26" r="14"/><path d="M24 8l-6 22 6-5 6 5z"/>'],
        ['A', 'Break line', 'The element continues beyond what is drawn', '<path d="M4 24h14l3-8 6 16 3-8h14"/>'],
        ['A', 'Centre line', 'Long-dash, short-dash line through the middle of an element', '<path d="M4 24h40" stroke-dasharray="12 3 3 3"/>'],
        ['A', 'Hidden line', 'Dashed: an edge above or behind the cut', '<path d="M4 24h40" stroke-dasharray="5 4"/>'],
        ['A', 'Revision cloud', 'Marks what changed in this revision; triangle gives its number', '<path d="M12 30a5 5 0 0 1 2-9 6 6 0 0 1 10-4 6 6 0 0 1 10 3 5 5 0 0 1 1 10 6 6 0 0 1-10 3 6 6 0 0 1-9 0 5 5 0 0 1-4-3z"/>'],
        ['A', 'Stair with direction', 'Arrow points up from the lower floor', '<path d="M8 8h32v32H8zM14 8v32M20 8v32M26 8v32M32 8v32M10 24h28l-4-3M38 24l-4 3"/>'],
        // materials
        ['A', 'Concrete (section)', 'Dots and small triangles', '<rect x="6" y="10" width="36" height="28"/><path d="M12 16l3 4h-5zM30 28l3 4h-5zM34 14l2 3h-4z"/><circle cx="22" cy="18" r=".8"/><circle cx="16" cy="30" r=".8"/><circle cx="26" cy="33" r=".8"/><circle cx="38" cy="24" r=".8"/>'],
        ['A', 'Brick / block (section)', 'Diagonal hatching at 45°', '<rect x="6" y="10" width="36" height="28"/><path d="M6 22l12-12M6 34l24-24M14 38l28-28M26 38l16-16M38 38l4-4"/>'],
        ['A', 'Earth', 'Groups of diagonal strokes', '<path d="M4 14h40M8 20l6-6M12 20l6-6M16 20l6-6M28 20l6-6M32 20l6-6M36 20l6-6M18 28l6-6M22 28l6-6M26 28l6-6"/>'],
        ['A', 'Insulation', 'Wavy or looped line across the thickness', '<rect x="6" y="14" width="36" height="20"/><path d="M6 24c3-12 6-12 9 0s6 12 9 0 6-12 9 0 6 12 9 0"/>'],
        ['A', 'Hard core / gravel', 'Irregular stones', '<rect x="6" y="14" width="36" height="20"/><path d="M10 20l4-2 3 3-3 4-4-1zM22 18l5 1 1 4-4 2-3-3zM33 20l4-1 2 4-3 3-4-2zM14 28l4 0 2 3-5 1zM26 28l4-1 3 3-4 2z"/>'],
        // structural
        ['S', 'Bar with hooks', 'Bent ends shown as hooks; a dot is a bar seen end-on', '<path d="M10 16v14h28V16"/><circle cx="16" cy="38" r="2" fill="currentColor"/><circle cx="24" cy="38" r="2" fill="currentColor"/><circle cx="32" cy="38" r="2" fill="currentColor"/>'],
        ['S', 'Stirrup / link', 'Closed loop around the main bars with hooked ends', '<rect x="12" y="8" width="24" height="32" rx="3"/><path d="M12 14l6-6M18 8l5 5"/><circle cx="16" cy="36" r="1.6" fill="currentColor"/><circle cx="32" cy="36" r="1.6" fill="currentColor"/><circle cx="16" cy="12" r="1.6" fill="currentColor"/><circle cx="32" cy="12" r="1.6" fill="currentColor"/>'],
        ['S', 'Bar range', 'Line with end marks shows how far a group of bars extends', '<path d="M8 14v20M40 14v20M8 24h32M24 10v28"/><circle cx="24" cy="24" r="2.4" fill="currentColor"/>'],
        ['S', 'Span direction', 'Half arrow = one-way slab, double arrow = two-way', '<rect x="6" y="10" width="36" height="28"/><path d="M12 24h24M12 24l5-4M36 24l-5 4"/>'],
        ['S', 'Column on plan', 'Filled or hatched section at a grid crossing', '<path d="M4 24h40M24 4v40" stroke-dasharray="8 2 2 2"/><rect x="16" y="16" width="16" height="16" fill="currentColor" fill-opacity=".45"/>'],
        ['S', 'Fillet weld', 'Triangle on the reference line; below = arrow side', '<path d="M6 24h30M36 24l8 14M14 24v10l10-10"/>'],
        ['S', 'Lap splice', 'Two bars side by side over the lap length', '<path d="M4 20h26M18 28h26M18 34v-3M30 34v-3M18 33h12"/>'],
        // electrical
        ['E', 'Light point (ceiling)', 'IEC 60617: circle with a cross', '<circle cx="24" cy="24" r="12"/><path d="M15.5 15.5l17 17M32.5 15.5l-17 17"/>'],
        ['E', 'Wall light', 'Half-filled or flat-backed light at the wall', '<path d="M6 36h36M12 36a12 12 0 0 1 24 0"/><path d="M16 28l16 0" opacity="0"/><path d="M17 27l14 9M31 27l-14 9"/>'],
        ['E', 'Fluorescent fitting', 'Long bar; two bars = twin tube', '<path d="M6 24h36M6 18v12M42 18v12"/>'],
        ['E', 'Emergency light', 'Light symbol in a square or with a filled part', '<rect x="10" y="10" width="28" height="28"/><circle cx="24" cy="24" r="9"/><path d="M17.6 17.6l12.8 12.8M30.4 17.6l-12.8 12.8"/>'],
        ['E', 'Switch, one-way', 'IEC: circle with one flag; each extra bar = one more gang', '<circle cx="16" cy="32" r="5"/><path d="M19.5 28.5l14-14M33.5 14.5l5 5"/>'],
        ['E', 'Switch, two-way', 'Flags on both sides of the circle', '<circle cx="24" cy="24" r="5"/><path d="M27.5 20.5l10-10M37.5 10.5l4 4M20.5 27.5l-10 10M10.5 37.5l-4-4"/>'],
        ['E', 'Switch (US)', 'Letter S; S2 = double pole, S3 = three-way, SD = dimmer', '<text x="24" y="32" font-size="22" text-anchor="middle" stroke="none" fill="currentColor">S</text>'],
        ['E', 'Socket outlet', 'IEC: half circle with a stem; more stems = more outlets', '<path d="M10 28a14 14 0 0 1 28 0M24 14V6M10 28h28"/>'],
        ['E', 'Socket (US duplex)', 'Circle with two parallel lines through it', '<circle cx="24" cy="24" r="11"/><path d="M19 8v32M29 8v32"/>'],
        ['E', 'Switched socket', 'Socket with a switch flag', '<path d="M10 30a14 14 0 0 1 28 0M10 30h28M24 16V8M34 20l8-8M42 12l3 3"/>'],
        ['E', 'Distribution board', 'Rectangle, usually half filled', '<rect x="8" y="14" width="32" height="20"/><path d="M8 34l32-20" opacity="0"/><path d="M8 14h32v20z" fill="currentColor" fill-opacity=".45" stroke="none"/>'],
        ['E', 'Junction box', 'Small circle or square, sometimes marked J', '<circle cx="24" cy="24" r="9"/><text x="24" y="28" font-size="11" text-anchor="middle" stroke="none" fill="currentColor">J</text>'],
        ['E', 'Telephone / data outlet', 'Triangle; filled = data, open = telephone', '<path d="M24 10l14 26H10z"/>'],
        ['E', 'TV outlet', 'Box or socket marked TV', '<rect x="10" y="14" width="28" height="20"/><text x="24" y="28" font-size="10" text-anchor="middle" stroke="none" fill="currentColor">TV</text>'],
        ['E', 'Earth', 'Three shortening bars under a stem', '<path d="M24 8v16M12 24h24M16 30h16M20 36h8"/>'],
        ['E', 'Home run', 'Arrow on a circuit line pointing to its board; ticks = number of wires', '<path d="M6 34c10-18 22-18 34-12M40 22l-7-1M40 22l-3 6M16 22l3 5M20 19l3 5"/>'],
        ['E', 'Ceiling fan', 'Circle with blades', '<circle cx="24" cy="24" r="4"/><path d="M24 20c-6-12 8-12 2-1M27.5 26c12 4 6 14-1 2M21 27c-8 10-16 0-1-3"/>'],
        // plumbing
        ['P', 'Gate valve', 'Two triangles tip to tip', '<path d="M4 24h8M36 24h8M12 14v20l24-20v20z"/>'],
        ['P', 'Check (non-return) valve', 'Valve with an arrow or one filled half', '<path d="M4 24h8M36 24h8M12 14v20l24-20v20z"/><path d="M12 14v20l12-10z" fill="currentColor" stroke="none"/>'],
        ['P', 'Globe valve', 'Valve symbol with a filled circle at the centre', '<path d="M4 24h8M36 24h8M12 14v20l24-20v20z"/><circle cx="24" cy="24" r="4" fill="currentColor"/>'],
        ['P', 'Floor drain', 'Circle or square with hatching, marked FD', '<circle cx="24" cy="24" r="11"/><path d="M16 17l15 15M14 24l10 10M24 14l10 10"/>'],
        ['P', 'Clean out', 'Circle marked CO at the end of a drain', '<circle cx="24" cy="24" r="10"/><text x="24" y="28" font-size="9" text-anchor="middle" stroke="none" fill="currentColor">CO</text>'],
        ['P', 'Manhole', 'Circle or square marked MH with cover and invert levels', '<rect x="10" y="10" width="28" height="28"/><circle cx="24" cy="24" r="9"/>'],
        ['P', 'Water closet (plan)', 'Cistern rectangle with an oval bowl', '<rect x="14" y="6" width="20" height="9"/><path d="M16 15c-4 12 0 26 8 26s12-14 8-26z"/>'],
        ['P', 'Wash basin (plan)', 'Rounded bowl against the wall', '<path d="M8 10h32v10a16 14 0 0 1-32 0z"/><circle cx="24" cy="20" r="1.5"/>'],
        ['P', 'Shower (plan)', 'Square tray with a cross or diagonal', '<rect x="8" y="8" width="32" height="32"/><path d="M8 8l32 32M40 8L8 40"/><circle cx="24" cy="24" r="3"/>'],
        ['P', 'Cold water pipe', 'Long dash with one short dash', '<path d="M4 24h40" stroke-dasharray="14 3 4 3"/>'],
        ['P', 'Hot water pipe', 'Long dash with two short dashes', '<path d="M4 24h40" stroke-dasharray="12 3 3 3 3 3"/>'],
        ['P', 'Soil / waste pipe', 'Heavy continuous line; vent pipes dashed', '<path d="M4 24h40" stroke-width="3.2"/>'],
        ['P', 'Riser / stack', 'Circle on the pipe: pipe going up or down through the floor', '<path d="M4 30h18"/><circle cx="28" cy="24" r="7"/><path d="M28 24l10-12"/>'],
        ['P', 'Flow direction', 'Arrow on the pipe; slope written beside it', '<path d="M4 24h40M26 18l8 6-8 6"/>'],
        // mechanical
        ['M', 'Supply air diffuser', 'Square with a cross (four-way throw)', '<rect x="8" y="8" width="32" height="32"/><path d="M8 8l32 32M40 8L8 40"/>'],
        ['M', 'Return / exhaust grille', 'Square with one diagonal', '<rect x="8" y="8" width="32" height="32"/><path d="M8 40L40 8"/>'],
        ['M', 'Duct (section)', 'Cross = supply duct, one diagonal = return or exhaust', '<rect x="6" y="14" width="16" height="20"/><path d="M6 14l16 20M22 14L6 34"/><rect x="28" y="14" width="16" height="20"/><path d="M28 34l16-20"/>'],
        ['M', 'Volume damper', 'Line across the duct with a handle', '<path d="M4 14h40M4 34h40M24 10v28M24 10l6-4"/>'],
        ['M', 'Fire damper', 'Damper marked FD at a rated wall', '<path d="M4 14h40M4 34h40M24 14v20"/><circle cx="24" cy="24" r="3" fill="currentColor"/>'],
        ['M', 'Fan', 'Circle with a tangent outlet', '<circle cx="22" cy="26" r="12"/><path d="M22 14h20v10H33"/>'],
        ['M', 'Fan coil / AC indoor unit', 'Rectangle marked FCU with supply and return', '<rect x="6" y="14" width="36" height="20"/><text x="24" y="28" font-size="9" text-anchor="middle" stroke="none" fill="currentColor">FCU</text>'],
        ['M', 'Thermostat', 'Circle marked T on the wall', '<circle cx="24" cy="24" r="10"/><text x="24" y="28" font-size="11" text-anchor="middle" stroke="none" fill="currentColor">T</text>'],
        // fire
        ['F', 'Sprinkler head', 'Small circle on the pipe; filled or crossed by type', '<path d="M4 24h14M30 24h14"/><circle cx="24" cy="24" r="6"/>'],
        ['F', 'Smoke detector', 'Circle or square marked S or SD', '<circle cx="24" cy="24" r="11"/><text x="24" y="28" font-size="10" text-anchor="middle" stroke="none" fill="currentColor">SD</text>'],
        ['F', 'Fire hose cabinet', 'Rectangle marked FHC at the wall', '<rect x="8" y="14" width="32" height="20"/><text x="24" y="28" font-size="9" text-anchor="middle" stroke="none" fill="currentColor">FHC</text>'],
        ['F', 'Fire extinguisher', 'Triangle or circle marked FE', '<path d="M24 8l16 30H8z"/><text x="24" y="33" font-size="8" text-anchor="middle" stroke="none" fill="currentColor">FE</text>'],
        ['F', 'Manual call point', 'Square with a filled centre', '<rect x="10" y="10" width="28" height="28"/><circle cx="24" cy="24" r="5" fill="currentColor"/>']
    ].map(([d, name, text, svg]) => ({ d, name, text, svg }));

    const NOTATION = [
        ['Reinforcement call-outs', [
            ['4Ø16 · 4Ø16-3500', 'Ethiopia, Europe', '4 bars of 16 mm diameter; the number after the dash is the bar length'],
            ['Ø12 c/c 200 · Ø12/200 · Ø12@200', 'Ethiopia, Europe', '12 mm bars every 200 mm, centre to centre'],
            ['Ø10-15 · Ø12 e=15', 'Germany, France, Southern Europe', '10 mm bars every 15 cm (spacing in centimetres)'],
            ['12H16-01-150 B1', 'UK (BS 8666)', '12 bars, type H (high yield), 16 mm, bar mark 01, at 150 mm, bottom layer outer'],
            ['T12-200 · Y12-200 · R8-150', 'UK (older), East and South Africa, India, Middle East', 'T / Y = high-yield bar, R = plain round mild steel; diameter then spacing in mm'],
            ['#4 @ 12" O.C.', 'USA (ACI)', 'Bar size 4 (4/8 in = 13 mm) every 12 inches on centre'],
            ['(4) #5 · 4-#6', 'USA', '4 bars of size 5 (16 mm) · 4 bars of size 6 (19 mm)'],
            ['15M @ 300', 'Canada', '15M bar (16 mm) every 300 mm'],
            ['N12-200 · SL82', 'Australia, New Zealand', 'N12 = 12 mm D500N bar at 200 mm · SL82 = square mesh'],
            ['12Ø @ 150 c/c · 4-16Ø · 8 TOR', 'India', 'Diameter is written before the Ø mark'],
            ['Φ8@200 · 4Φ25 · C8@200', 'China', 'Steel grade is shown by the Φ variant or a letter; diameter then spacing'],
            ['D13@200 · 4-D19', 'Japan, Korea', 'Deformed bar D13 (13 mm) every 200 mm'],
            ['B1 B2 T1 T2 · NF FF · EF EW · T&B', 'All', 'Layer and face: bottom / top, first / second layer, near / far face, each face, each way, top and bottom'],
            ['A393 · BRC · WWF 6x6', 'UK / USA', 'Welded mesh (fabric) reinforcement']
        ]],
        ['Concrete and steel grades', [
            ['C25 · C-25', 'Ethiopia, UK (older), China', 'Characteristic cube strength 25 MPa'],
            ['C25/30', 'Eurocode, Ethiopia (ES EN)', 'Cylinder 25 MPa / cube 30 MPa'],
            ['M25', 'India', 'Cube strength 25 MPa'],
            ["f'c = 4000 psi", 'USA', 'Cylinder strength ≈ 28 MPa'],
            ['K-300', 'Indonesia', 'Cube strength 300 kg/cm² ≈ 29 MPa'],
            ['S-400 · S500 · B500B', 'Europe, Ethiopia', 'Reinforcing steel, yield 400 / 500 MPa'],
            ['Grade 60 · Fe500 · HRB400', 'USA · India · China', 'Yield 420 MPa · 500 MPa · 400 MPa'],
            ['IPE 200 · HEA 240 · UB 305x165x40 · W12x26', 'Europe · UK · USA', 'Rolled steel sections: depth, width and weight']
        ]],
        ['Levels, dimensions and scales', [
            ['+3.20 · ±0.00', 'Metric countries', 'Level in metres from the project zero'],
            ['FFL · SSL · TOC · IL', 'UK and former British practice', 'Finished floor level · structural slab level · top of concrete · invert level'],
            ["EL. 100'-0\" · T.O.S.", 'USA', "Elevation in feet and inches; ground floor is often 100'-0\""],
            ['1:50 · 1:100', 'Metric', '1 cm on paper = 0.5 m · 1 m'],
            ['1/4" = 1\'-0"', 'USA', 'Scale 1:48'],
            ["10'-6\"", 'USA, Liberia, Myanmar', '10 feet 6 inches = 3.200 m'],
            ['NTS', 'All', 'Not to scale'],
            ['Ground · 1st · 2nd', 'UK, Europe, Ethiopia', 'First floor is the one above the ground floor'],
            ['Level 1 · 1F · 1st floor', 'USA, East Asia', 'The first floor IS the ground floor – check the levels']
        ]],
        ['Pipes', [
            ['Ø20 · Ø110', 'Metric plastic pipes', 'Outside diameter in mm (PPR, PVC, HDPE)'],
            ['DN25', 'ISO, Europe', 'Nominal size 25 mm (about a 1 inch bore)'],
            ['3/4" · 1 1/2"', 'USA, steel and copper pipe', 'Nominal pipe size in inches'],
            ['PN 16 · SDR 11 · Sch 40', 'All', 'Pressure class 16 bar · diameter-to-wall ratio · US wall thickness series'],
            ['CW · HW · HWR · SP · WP · VP · RWP', 'All', 'Cold water · hot water · hot water return · soil · waste · vent · rain water pipe'],
            ['1:40 · 2 %', 'All', 'Fall of a drain: 1 in 40 = 2.5 %']
        ]],
        ['Electrical', [
            ['3x2.5 mm² · 5x16 mm²', 'IEC countries', 'Number of conductors × cross-section'],
            ['2#12, #12G – 3/4"C', 'USA', 'Two AWG 12 conductors and an AWG 12 earth in a 3/4 inch conduit'],
            ['16A SP · 63A TPN', 'IEC countries', 'Rated current and poles: single pole · three pole and neutral'],
            ['C16 · B10', 'IEC', 'Miniature circuit breaker: trip curve and current'],
            ['L1 / 3 · DB-1/L3', 'All', 'Circuit number on a board'],
            ['IP44 · IP65', 'IEC', 'Protection against dust and water'],
            ['230/400 V 50 Hz · 120/208 V 60 Hz', 'Europe, Africa, Asia · North America', 'Supply voltage and frequency']
        ]],
        ['Sheet numbers and layers', [
            ['A-101 · S-201 · P-301 · M-401 · E-501', 'USA and international offices', 'Discipline letter, sheet type, sequence'],
            ['A-WALL-FULL · S-COLS · P-SANR-PIPE', 'AIA / US National CAD Standard', 'Discipline – major group – minor group'],
            ['A-G25-M-Walls', 'UK (BS 1192)', 'Role – classification – presentation – description'],
            ['A-21---- · E63', 'ISO 13567 with SfB numbers', 'Discipline and building element number']
        ]]
    ];

    const STANDARDS = [
        ['Drawing presentation', 'ISO 128 (lines and views), ISO 5455 (scales), ISO 7200 (title blocks), ISO 129 (dimensions), ISO 7519 (general arrangement drawings)', 'Line types, projection, scales and dimension style used almost everywhere outside North America.'],
        ['Layer naming', 'AIA CAD Layer Guidelines / US National CAD Standard · BS 1192 and ISO 19650 · ISO 13567', 'The app reads all three and translates layer names written in French, German, Spanish, Portuguese, Italian and Turkish.'],
        ['Structural – concrete', 'Eurocode 2 (EN 1992) and ES EN 1992 · ACI 318 · BS 8110 · IS 456 · AS 3600 · GB 50010', 'Each code writes bar call-outs and concrete grades its own way; see Notation.'],
        ['Reinforcement detailing', 'BS 8666 (shape codes) · ISO 3766 · ACI 315 · IS 2502 · SP 34', 'Bar marks, shape codes and bending schedules.'],
        ['Structural – steel', 'Eurocode 3 · AISC 360 · BS 5950 · ISO 2553 / AWS A2.4 (weld symbols)', 'Section names and weld symbols.'],
        ['Architectural', 'ISO 4157 (designation of buildings and rooms) · ISO 7519 · BS 1192 · national practice', 'Door, window, section and level symbols are nearly the same worldwide.'],
        ['Plumbing and drainage', 'EN 806 and EN 12056 · ISO 6412 · BS EN 12056 · IPC / UPC (USA) · ASME A112', 'Pipe abbreviations and fixture symbols.'],
        ['Mechanical (HVAC)', 'ISO 14617 · ASHRAE and SMACNA symbols · CIBSE · EN 12792', 'Duct, diffuser and equipment symbols.'],
        ['Electrical', 'IEC 60617 (graphical symbols) · IEC 60364 · BS 7671 · NFPA 70 (NEC) and IEEE 315', 'IEC symbols are used in Europe, Africa and most of Asia; the American set differs for switches and sockets.'],
        ['Fire protection', 'ISO 7240 · EN 54 · NFPA 13, 72 and 170 · BS 5839', 'Detector, sprinkler and hose symbols.']
    ].map(([k, v, t]) => ({ k, v, t }));

    const DrawingStd = { DISC, ABBR, abbr, words, term, layerInfo, layerRole, bar, barText, pipe, discipline, DNAME, unitsOf, feetInch, decode, explain, language, SYMBOLS, NOTATION, STANDARDS, fold, cleanText };
    global.DrawingStd = DrawingStd;
    if (typeof module !== 'undefined' && module.exports) module.exports = DrawingStd;
})(typeof window !== 'undefined' ? window : globalThis);
