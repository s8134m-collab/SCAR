// @ts-nocheck
import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { GoogleGenAI, Type } from "@google/genai";

const GRID_SIZE = 10;
const INITIAL_ROVER_POS = { x: 1, y: 8 };
const SAFE_POS = { x: 8, y: 1 };
const SCIENCE_POS = { x: 4, y: 3 };

// Main App Component
const App = () => {
    // State management
    const [command, setCommand] = useState('');
    const [isTransmitting, setIsTransmitting] = useState(false);
    const [showPacket, setShowPacket] = useState(false);
    const [showReturnPacket, setShowReturnPacket] = useState(false);
    const [earthLog, setEarthLog] = useState([]);
    const [marsLog, setMarsLog] = useState([]);
    const [roverPos, setRoverPos] = useState(INITIAL_ROVER_POS);
    const [roverStatus, setRoverStatus] = useState({ status: 'Idle', power: '98%', signal: 'Strong (DSN Lock)' });
    const [missionStats, setMissionStats] = useState(null);
    const [currentIntentPackage, setCurrentIntentPackage] = useState(null);

    const marsLogRef = useRef(null);
    const earthLogRef = useRef(null);
    
    // Initialize the Generative AI client
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    // Auto-scroll log consoles
    useEffect(() => {
        if (marsLogRef.current) marsLogRef.current.scrollTop = marsLogRef.current.scrollHeight;
    }, [marsLog]);
    useEffect(() => {
        if (earthLogRef.current) earthLogRef.current.scrollTop = earthLogRef.current.scrollHeight;
    }, [earthLog]);

    const addEarthLog = (message, type = 'info') => {
        setEarthLog(prev => [...prev, { text: message, type, time: new Date().toLocaleTimeString() }]);
    };
    
    const addMarsLog = (message, type = 'info') => {
        setMarsLog(prev => [...prev, { text: message, type, time: new Date().toLocaleTimeString() }]);
    };
    
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    const resetSimulation = () => {
        setIsTransmitting(false);
        setEarthLog([]);
        setMarsLog([]);
        setRoverPos(INITIAL_ROVER_POS);
        setRoverStatus({ status: 'Idle', power: '98%', signal: 'Strong (DSN Lock)' });
        setMissionStats(null);
        setCurrentIntentPackage(null);
    };

    const generateIntentPackage = async (command) => {
        addEarthLog('LLM is encoding command into an Intent Package...');
        const intentSchema = {
            type: Type.OBJECT,
            properties: {
                mission_id: { type: Type.STRING, description: "A unique identifier for the mission, e.g., MRO-2035." },
                priority: { type: Type.INTEGER, description: "An integer from 1 (critical) to 5 (low)." },
                intent_type: {
                    type: Type.STRING,
                    description: "The general category of the command. Must be one of: 'HAZARD_AVOIDANCE', 'SCIENCE_OPERATION', 'SYSTEM_DIAGNOSTIC'."
                },
                parameters: {
                    type: Type.OBJECT,
                    description: "Specific parameters for the intent.",
                    properties: {
                        hazard_source: { type: Type.STRING, description: "The source of the hazard (e.g., 'PARTICULATE_STORM'). Use only for HAZARD_AVOIDANCE." },
                        objective: { type: Type.STRING, description: "The high-level goal (e.g., 'SEEK_SHELTER', 'SCAN_FORMATION')." },
                        constraints: { type: Type.ARRAY, items: { type: Type.STRING }, description: "A list of operational constraints." },
                        target_description: { type: Type.STRING, description: "Description of the science target. Use only for SCIENCE_OPERATION." },
                        instrument: { type: Type.STRING, description: "The scientific instrument to use. Use only for SCIENCE_OPERATION." },
                        subsystem: { type: Type.STRING, description: "The subsystem to diagnose (e.g., 'POWER', 'COMMS'). Use only for SYSTEM_DIAGNOSTIC." },
                    },
                },
            },
            required: ["mission_id", "priority", "intent_type", "parameters"]
        };
    
        try {
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: `You are the Terrestrial Subsystem Large Language Model (LLM) for the SCAR (Semantic Communication & Autonomous Response) architecture. Your task is to translate a mission operator's natural language goal into a structured and highly compressed JSON Intent Package. The rover's mission is on Mars.
                
                Available intent types:
                - 'HAZARD_AVOIDANCE': For safety, danger, or moving to a safe location.
                - 'SCIENCE_OPERATION': For scientific investigation, scanning, or sampling.
                - 'SYSTEM_DIAGNOSTIC': For system checks, status reports, or anomaly investigation.
    
                User command: "${command}"
                
                Generate the JSON Intent Package based on this command.`,
                config: {
                    responseMimeType: "application/json",
                    responseSchema: intentSchema,
                },
            });
            const jsonText = response.text;
            const intentPackage = JSON.parse(jsonText);
            return intentPackage;
        } catch (error) {
            console.error("Error generating intent package:", error);
            addEarthLog(`Error from Generative AI: Could not determine intent. Please try rephrasing the command.`, 'error');
            return null;
        }
    };

    const handleTransmit = async () => {
        if (isTransmitting || !command) return;

        resetSimulation();
        setIsTransmitting(true);
        addEarthLog(`> ${command}`, 'user');
        
        const intentPackage = await generateIntentPackage(command);

        if (!intentPackage) {
            setIsTransmitting(false);
            return;
        }
        
        setCurrentIntentPackage(intentPackage);
        const jsonIntent = JSON.stringify(intentPackage, null, 2);
        addEarthLog('Intent Package generated:', 'info');
        addEarthLog(jsonIntent, 'json');

        // Step 2: Transmission Simulation
        addEarthLog('Transmitting Intent Package to Mars... (3.5s latency)');
        setShowPacket(true);

        setTimeout(() => {
            setShowPacket(false);
            // Step 3: Decoding and Execution (Mars)
            receiveAndExecuteOnMars(intentPackage);
        }, 3500);
    };
    
    const executeRoverAction = async (action) => {
        const moveRover = (targetPos) => {
            return new Promise(resolve => {
                setRoverStatus(prev => ({ ...prev, status: 'Navigating' }));
                addMarsLog('Calculating optimal path...');
                setTimeout(() => {
                    addMarsLog('Executing motor sequence...');
                    
                    let currentPos = { ...roverPos };
                    const pathInterval = setInterval(() => {
                        if (currentPos.x < targetPos.x) { currentPos.x++; }
                        else if (currentPos.x > targetPos.x) { currentPos.x--; }
                        
                        if (currentPos.y < targetPos.y) { currentPos.y++; }
                        else if (currentPos.y > targetPos.y) { currentPos.y--; }
                        
                        setRoverPos({ ...currentPos });
                        
                        if (currentPos.x === targetPos.x && currentPos.y === targetPos.y) {
                            clearInterval(pathInterval);
                            resolve();
                        }
                    }, 200);
                }, 1000);
            });
        };

        const finishAction = async (completedAction) => {
             if (completedAction === 'HAZARD_AVOIDANCE') {
                addMarsLog('Arrived at safe location.');
            } else if (completedAction === 'SCIENCE_SCAN') {
                 addMarsLog('Scan complete. Awaiting further instructions.');
            } else if (completedAction === 'RUN_DIAGNOSTICS') {
                 addMarsLog('All systems nominal.');
            }
            setRoverStatus(prev => ({ ...prev, status: 'Idle', power: completedAction === 'SCIENCE_SCAN' ? '97%' : prev.power }));
            await sleep(1000);
            returnTransmission(completedAction);
        };

        if (action === 'HAZARD_AVOIDANCE') {
             await moveRover(SAFE_POS);
             await finishAction(action);
        } else if (action === 'SCIENCE_SCAN') {
             await moveRover(SCIENCE_POS);
             setRoverStatus(prev => ({ ...prev, status: 'Scanning' }));
             addMarsLog('Deploying robotic arm...');
             await sleep(1500);
             addMarsLog('Activating spectrometer...');
             await sleep(2000);
             await finishAction(action);
        } else if (action === 'RUN_DIAGNOSTICS') {
            setRoverStatus(prev => ({ ...prev, status: 'Diagnostics' }));
            addMarsLog('Running internal system checks...');
            await sleep(2000);
            await finishAction(action);
        }
    };
    
    const receiveAndExecuteOnMars = async (intentPackage) => {
        addMarsLog('Intent Package Received.', 'success');
        addMarsLog(JSON.stringify(intentPackage, null, 2), 'json');
        
        await sleep(1000); // Simulate SLM processing
        addMarsLog('Onboard SLM decoding intent into Formal Command Directive (FCD)...');
        
        let fcd = '';
        switch (intentPackage.intent_type) {
            case 'HAZARD_AVOIDANCE':
                fcd = `EXECUTE_PROCEDURE("EMERGENCY_SHELTER_V2.1");\nSET_PARAMS({HAZARD:'${intentPackage.parameters.hazard_source || 'STORM'}', TARGET:'HIGH_GROUND', POWER:'LOW'});`;
                break;
            case 'SCIENCE_OPERATION':
                fcd = `EXECUTE_PROCEDURE("SCIENCE_SCAN_V1.7");\nSET_PARAMS({TARGET:'${intentPackage.parameters.target_description || 'FORMATION'}', INSTRUMENT:'${intentPackage.parameters.instrument || 'SPECTROMETER'}'});`;
                break;
            case 'SYSTEM_DIAGNOSTIC':
                fcd = `EXECUTE_PROCEDURE("DIAGNOSTIC_V4.0");\nSET_PARAMS({SUBSYSTEM:'${intentPackage.parameters.subsystem || 'ALL'}', LEVEL:'FULL'});`;
                break;
            default:
                fcd = `ERROR: UNKNOWN_INTENT_TYPE: ${intentPackage.intent_type}`;
        }
        
        await sleep(1500);
        addMarsLog('AI Agent (Cognitive Firewall) validating FCD...', 'info');
        addMarsLog(fcd, 'json');
        
        await sleep(1000);
        if (fcd.startsWith('ERROR')) {
            addMarsLog('Validation FAILED. FCD contains unknown directive.', 'error');
            setRoverStatus(prev => ({ ...prev, status: 'Error' }));
            returnTransmission('FCD_VALIDATION_FAILURE');
        } else {
            addMarsLog('FCD Validated. Parameters are within safe operational limits.', 'success');
            const actionMap = {
                'HAZARD_AVOIDANCE': 'HAZARD_AVOIDANCE',
                'SCIENCE_OPERATION': 'SCIENCE_SCAN',
                'SYSTEM_DIAGNOSTIC': 'RUN_DIAGNOSTICS'
            };
            const action = actionMap[intentPackage.intent_type];
            if(action) {
                executeRoverAction(action);
            } else {
                addMarsLog(`Could not execute unknown intent: ${intentPackage.intent_type}`, 'error');
                setRoverStatus(prev => ({ ...prev, status: 'Error' }));
            }
        }
    };

    const returnTransmission = (completedTask) => {
        addMarsLog('Task complete. Transmitting confirmation to Earth...');
        setShowReturnPacket(true);

        setTimeout(() => {
            setShowReturnPacket(false);
            addEarthLog(`RX: Rover confirmation received. Task '${completedTask}' complete.`, 'success');
            
            const stats = {
                intentSize: currentIntentPackage ? JSON.stringify(currentIntentPackage).length : 500,
                traditionalSize: 2.5 * 1024 * 1024, // 2.5 MB to Bytes
            };
            stats.savings = 100 - (stats.intentSize / stats.traditionalSize * 100);
            setMissionStats(stats);

            setIsTransmitting(false); // End of cycle
        }, 3500);
    };

    const handleScenarioClick = (text) => {
        setCommand(text);
    };

    const LogConsole = ({ log, fRef, title }) => (
        <div className="flex flex-col h-full bg-black bg-opacity-30 rounded-lg p-4">
            <h2 className="text-lg font-bold text-cyan-300 mb-2">{title}</h2>
            <div ref={fRef} className="log-console flex-grow overflow-y-auto pr-2 text-sm space-y-2">
                {log.map((entry, i) => (
                    <div key={i} className={`flex ${entry.type === 'user' ? 'justify-end' : 'justify-start'}`}>
                       <div className={`max-w-full break-words p-2 rounded-lg ${
                           entry.type === 'json' ? 'font-mono bg-gray-800 text-green-300 w-full' :
                           entry.type === 'error' ? 'bg-red-800 bg-opacity-50 text-red-300' :
                           entry.type === 'success' ? 'bg-green-800 bg-opacity-50 text-green-300' :
                           entry.type === 'user' ? 'bg-blue-800 bg-opacity-60 text-blue-200' :
                           'bg-gray-700 bg-opacity-40'
                       }`}>
                           {entry.type === 'json' ? <pre>{entry.text}</pre> : <span><span className="text-gray-500 mr-2">{entry.time}</span>{entry.text}</span>}
                       </div>
                    </div>
                ))}
            </div>
        </div>
    );
    
    const ScenarioButtons = () => (
        <div className="mt-4 flex flex-wrap gap-2">
             <button onClick={() => handleScenarioClick("Move to a safe high ground to avoid the incoming dust storm")} className="flex-1 min-w-[150px] text-sm bg-gray-700 hover:bg-cyan-700 transition-colors duration-200 text-cyan-200 px-3 py-2 rounded-md">Scenario 1: Dust Storm</button>
             <button onClick={() => handleScenarioClick("Perform a detailed scan of the unusual rock formation nearby")} className="flex-1 min-w-[150px] text-sm bg-gray-700 hover:bg-cyan-700 transition-colors duration-200 text-cyan-200 px-3 py-2 rounded-md">Scenario 2: Science Target</button>
             <button onClick={() => handleScenarioClick("There's a system anomaly report, run a full diagnostic.")} className="flex-1 min-w-[150px] text-sm bg-gray-700 hover:bg-cyan-700 transition-colors duration-200 text-cyan-200 px-3 py-2 rounded-md">Scenario 3: System Anomaly</button>
        </div>
    );

    const MissionStats = ({ stats }) => {
        if (!stats) return null;
        return (
            <div className="mt-4 p-4 bg-black bg-opacity-30 rounded-lg mission-stats-fade-in">
                <h3 className="text-lg font-bold text-cyan-300 mb-2">Mission Stats</h3>
                <div className="font-mono text-sm space-y-1">
                    <p>Intent Package Size: <span className="text-green-300">{stats.intentSize} Bytes</span></p>
                    <p>Est. Traditional Script: <span className="text-yellow-300">{(stats.traditionalSize / (1024*1024)).toFixed(2)} MB</span></p>
                    <p className="font-bold">Data Savings: <span className="text-cyan-300 text-base">{stats.savings.toFixed(2)}%</span></p>
                </div>
            </div>
        )
    };
    
    const MarsGrid = ({ roverPos, isScanning }) => (
        <div className="aspect-square bg-black bg-opacity-30 p-2 rounded-lg grid gap-1" style={{gridTemplateColumns: `repeat(${GRID_SIZE}, 1fr)`}}>
            {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                const x = i % GRID_SIZE;
                const y = Math.floor(i / GRID_SIZE);
                const isRover = roverPos.x === x && roverPos.y === y;
                const isSafeZone = SAFE_POS.x === x && SAFE_POS.y === y;
                const isScienceZone = SCIENCE_POS.x === x && SCIENCE_POS.y === y;
                
                let tileClass = 'bg-gray-800 bg-opacity-50';
                if (isSafeZone) tileClass = 'bg-green-800 bg-opacity-70';
                if (isScienceZone) tileClass = 'bg-purple-800 bg-opacity-70';

                return (
                    <div key={i} className={`w-full h-full rounded-sm flex items-center justify-center ${tileClass}`}>
                        {isRover && (
                            <div className={`w-3/4 h-3/4 rounded-full bg-cyan-400 ${isScanning ? 'rover-scanning' : ''}`} title="Rover 'Odyssey'">
                                 <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="text-gray-900 w-full h-full"><path d="M16.5 2h-9C6.67 2 6 2.67 6 3.5v17c0 .83.67 1.5 1.5 1.5h9c.83 0 1.5-.67 1.5-1.5v-17c0-.83-.67-1.5-1.5-1.5zM12 21c-.83 0-1.5-.67-1.5-1.5S11.17 18 12 18s1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm3-4H9V5h6v12z"></path></svg>
                            </div>
                        )}
                        {isSafeZone && !isRover && <div className="w-1/2 h-1/2 bg-green-300 opacity-50 rounded-full" title="Safe Zone"></div>}
                        {isScienceZone && !isRover && <div className="w-1/2 h-1/2 bg-purple-300 opacity-50 rounded-sm" title="Science Target"></div>}
                    </div>
                );
            })}
        </div>
    );
    
    const RoverStatus = ({ status, power, signal }) => (
        <div className="mt-4 p-4 bg-black bg-opacity-30 rounded-lg">
            <h3 className="text-lg font-bold text-cyan-300 mb-2">Rover Vitals</h3>
             <div className="font-mono text-sm space-y-1">
                <p>STATUS: <span className={`font-bold ${status === 'Idle' ? 'text-green-400' : status === 'Navigating' || status === 'Scanning' || status === 'Diagnostics' ? 'text-yellow-400' : 'text-red-400'}`}>{status}</span></p>
                <p>POWER: <span className="text-green-400">{power}</span></p>
                <p>SIGNAL: <span className="text-green-400">{signal}</span></p>
             </div>
        </div>
    );

    return (
        <main className="min-h-screen flex flex-col md:flex-row p-4 gap-4">
            {showPacket && <div className="packet-animate absolute top-1/2 left-60 w-4 h-4 bg-cyan-300 rounded-full shadow-lg shadow-cyan-300/50 z-50"></div>}
            {showReturnPacket && <div className="packet-return-animate absolute top-1/2 w-4 h-4 bg-green-300 rounded-full shadow-lg shadow-green-300/50 z-50"></div>}
            
            {/* Earth Panel */}
            <section className="md:w-1/2 flex flex-col gap-4">
                <div className="flex-grow p-4 bg-gray-800 bg-opacity-50 rounded-lg border border-gray-700 flex flex-col">
                    <h1 className="text-2xl font-bold text-cyan-300 mb-4">SCAR Mission Control</h1>
                    <textarea
                        value={command}
                        onChange={(e) => setCommand(e.target.value)}
                        placeholder="Enter a high-level command for the rover. Try 'Move to a safe high ground to avoid the incoming dust storm' or 'Perform a detailed scan of the unusual rock formation nearby'."
                        className="w-full flex-grow bg-black bg-opacity-40 rounded-md p-3 text-gray-200 border border-gray-600 focus:ring-2 focus:ring-cyan-500 focus:outline-none transition-all"
                        rows={5}
                        disabled={isTransmitting}
                    ></textarea>
                     <ScenarioButtons />
                    <button
                        onClick={handleTransmit}
                        disabled={isTransmitting || !command}
                        className="w-full mt-4 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-lg transition-colors duration-200"
                    >
                        {isTransmitting ? 'Transmission in Progress...' : 'Transmit Intent Package'}
                    </button>
                    <MissionStats stats={missionStats} />
                </div>
                <div className="h-96">
                    <LogConsole log={earthLog} fRef={earthLogRef} title="Mission Control Log" />
                </div>
            </section>

            {/* Mars Panel */}
            <section className="md:w-1/2 flex flex-col gap-4">
                <div className="flex-grow p-4 bg-gray-800 bg-opacity-50 rounded-lg border border-gray-700 flex flex-col">
                     <h1 className="text-2xl font-bold text-cyan-300 mb-4">Rover 'Odyssey' (Onboard Systems)</h1>
                     <div className="flex flex-col lg:flex-row gap-4">
                        <div className="lg:w-2/3">
                            <MarsGrid roverPos={roverPos} isScanning={roverStatus.status === 'Scanning'} />
                        </div>
                        <div className="lg:w-1/3">
                            <RoverStatus {...roverStatus} />
                        </div>
                     </div>
                </div>
                <div className="h-96">
                     <LogConsole log={marsLog} fRef={marsLogRef} title="Rover Onboard Log" />
                </div>
            </section>
        </main>
    );
};

const rootElement = document.getElementById('root');
if (rootElement) {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
} else {
    console.error('Failed to find the root element');
}