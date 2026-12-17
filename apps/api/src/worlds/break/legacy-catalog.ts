// Estratto dichiarativo del catalogo THE BREAK v1.2. Vedi docs/worlds/break/sprint-07-break-legacy.md.
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";

export const legacyCatalog: BreakLegacyCatalog = {
  "source": "THE_BREAK_v1.2.html",
  "disciplines": [
    {
      "id": "A",
      "title": "Storia e cultura",
      "description": "Origini, contesto sociale, artisti, gruppi, movimenti e contaminazioni."
    },
    {
      "id": "B",
      "title": "Educazione all’ascolto",
      "description": "Album, strumenti, ritmo, campioni, linguaggio dei produttori."
    },
    {
      "id": "C",
      "title": "Teoria musicale",
      "description": "Battute, metrica, groove, scale, intervalli, accordi, melodie e bassline."
    },
    {
      "id": "D",
      "title": "Beatmaking e composizione",
      "description": "Sampling, batterie, sound design, scelta dei suoni e arrangiamento."
    },
    {
      "id": "E",
      "title": "FL Studio e audio",
      "description": "MIDI, plugin, registrazione, effetti, mixing e mastering."
    }
  ],
  "modules": [
    {
      "id": "m0",
      "title": "Le origini",
      "weeks": [
        {
          "id": "w0-0",
          "title": "Prima del rap: Bronx e breakbeat",
          "goal": "Comprendere il contesto, i quattro elementi e la pulsazione.",
          "tasks": [
            {
              "id": "w0-0-t0",
              "text": "Guarda Hip-Hop Evolution, stagione 1 episodio 1."
            },
            {
              "id": "w0-0-t1",
              "text": "Esplora Smithsonian e Cornell: origini, block party, DJ Kool Herc."
            },
            {
              "id": "w0-0-t2",
              "text": "Guarda Grandmaster Flash: Quick Mix Theory (cerca il video nella biblioteca)."
            },
            {
              "id": "w0-0-t3",
              "text": "Ascolta i cinque brani della playlist Side A e confronta Good Times e Rapper’s Delight."
            },
            {
              "id": "w0-0-t4",
              "text": "Studia pulsazione, BPM, battuta e metrica in 4/4."
            },
            {
              "id": "w0-0-t5",
              "text": "Crea un breakbeat originale di 4 battute in FL Studio con kick, snare e hi-hat; prova a suonarlo sui pad."
            },
            {
              "id": "w0-0-t6",
              "text": "Verifica: spiega la differenza tra rap e hip-hop, tra pulsazione e battuta, tra break e loop."
            }
          ]
        },
        {
          "id": "w0-1",
          "title": "Dalla festa al disco",
          "goal": "Old school, primi successi, MC e groove.",
          "tasks": [
            {
              "id": "w0-1-t0",
              "text": "Leggi Jeff Chang: sezioni sulle origini e sul Bronx."
            },
            {
              "id": "w0-1-t1",
              "text": "Ascolta Kurtis Blow, The Message, Run-DMC e Planet Rock: confronta i suoni."
            },
            {
              "id": "w0-1-t2",
              "text": "Studia DJing, MCing, breaking e writing; annota il ruolo delle comunità."
            },
            {
              "id": "w0-1-t3",
              "text": "Imposta FL Studio: audio, MIDI input, clock e trasporto; riconosci Channel Rack, Piano Roll, Playlist e Mixer."
            },
            {
              "id": "w0-1-t4",
              "text": "Crea due pattern di 4 battute: uno funk e uno con sonorità elettroniche; descrivi le differenze."
            },
            {
              "id": "w0-1-t5",
              "text": "Verifica: racconta come il rap è passato dalle feste alle registrazioni."
            }
          ]
        }
      ]
    },
    {
      "id": "m1",
      "title": "Il ritmo",
      "weeks": [
        {
          "id": "w1-0",
          "title": "Tempo, battute e suddivisioni",
          "goal": "Riconoscere 4/4, quarti, ottavi e sedicesimi.",
          "tasks": [
            {
              "id": "w1-0-t0",
              "text": "Completa le sezioni beat del corso Ableton Learning Music."
            },
            {
              "id": "w1-0-t1",
              "text": "Conta a voce le battute su Funky Drummer e Paid in Full."
            },
            {
              "id": "w1-0-t2",
              "text": "Suona quarti, ottavi e sedicesimi con metronomo sull’Akai."
            },
            {
              "id": "w1-0-t3",
              "text": "Programma tre pattern con BPM uguale e suddivisioni diverse."
            },
            {
              "id": "w1-0-t4",
              "text": "Verifica: registra 8 battute stabili senza confondere beat e bar."
            }
          ]
        },
        {
          "id": "w1-1",
          "title": "Accenti, sincopi e batteria",
          "goal": "Capire kick, snare, hi-hat, backbeat e spazi.",
          "tasks": [
            {
              "id": "w1-1-t0",
              "text": "Ascolta The Low End Theory e Moment of Truth: dove cade lo snare?"
            },
            {
              "id": "w1-1-t1",
              "text": "Studia accenti, sincopi, ghost notes e fill."
            },
            {
              "id": "w1-1-t2",
              "text": "Costruisci kick e snare, poi aggiungi hi-hat e ghost notes in FPC o Channel Rack."
            },
            {
              "id": "w1-1-t3",
              "text": "Crea tre groove a 88 BPM variando solo il kick; rappa sopra."
            },
            {
              "id": "w1-1-t4",
              "text": "Verifica: spiega quali cambiamenti spostano la percezione del ritmo."
            }
          ]
        },
        {
          "id": "w1-2",
          "title": "Swing, velocity e microtiming",
          "goal": "Distinguere posizione, intensità e feel.",
          "tasks": [
            {
              "id": "w1-2-t0",
              "text": "Ascolta Voodoo e Donuts; leggi l’introduzione di Dilla Time."
            },
            {
              "id": "w1-2-t1",
              "text": "Studia swing, quantizzazione, velocity e microtiming."
            },
            {
              "id": "w1-2-t2",
              "text": "Confronta pattern dritto, swing e note spostate manualmente."
            },
            {
              "id": "w1-2-t3",
              "text": "Registra un groove sui pad e confrontalo con la versione quantizzata."
            },
            {
              "id": "w1-2-t4",
              "text": "Verifica: esporta tre loop e descrivi il pocket di ciascuno."
            }
          ]
        }
      ]
    },
    {
      "id": "m2",
      "title": "L’arte del sampling",
      "weeks": [
        {
          "id": "w2-0",
          "title": "Digging e ascolto selettivo",
          "goal": "Scoprire materiale musicale e comprendere l’estetica del sample.",
          "tasks": [
            {
              "id": "w2-0-t0",
              "text": "Leggi Making Beats: introduzione e capitoli sul digging."
            },
            {
              "id": "w2-0-t1",
              "text": "Guarda Rhythm Roulette – 9th Wonder."
            },
            {
              "id": "w2-0-t2",
              "text": "Ascolta funk, jazz e soul: individua tre frammenti interessanti."
            },
            {
              "id": "w2-0-t3",
              "text": "Crea una cartella di campioni autorizzati; annota provenienza, BPM e carattere."
            },
            {
              "id": "w2-0-t4",
              "text": "Verifica: motiva la scelta di un campione senza parlare di plugin."
            }
          ]
        },
        {
          "id": "w2-1",
          "title": "Loop, pitch e time stretching",
          "goal": "Manipolare audio senza confondere altezza e durata.",
          "tasks": [
            {
              "id": "w2-1-t0",
              "text": "Studia il case study Joe Chambers / Nas."
            },
            {
              "id": "w2-1-t1",
              "text": "Leggi il manuale Edison e individua transienti, punti di taglio e loop."
            },
            {
              "id": "w2-1-t2",
              "text": "Crea un loop di 2 o 4 battute da materiale autorizzato."
            },
            {
              "id": "w2-1-t3",
              "text": "Confronta repitch e time stretching, ascoltando artefatti e variazioni."
            },
            {
              "id": "w2-1-t4",
              "text": "Verifica: esporta due versioni con tempo uguale e pitch diverso."
            }
          ]
        },
        {
          "id": "w2-2",
          "title": "Chopping e resampling",
          "goal": "Trasformare un campione in una nuova frase.",
          "tasks": [
            {
              "id": "w2-2-t0",
              "text": "Guarda una seconda sessione Rhythm Roulette."
            },
            {
              "id": "w2-2-t1",
              "text": "Studia Slicex o Fruity Slicer: marker, assegnazione e playback."
            },
            {
              "id": "w2-2-t2",
              "text": "Mappa i chop sui pad e suona tre sequenze diverse."
            },
            {
              "id": "w2-2-t3",
              "text": "Resampla una frase; applica filtro e inviluppo per pulire i tagli."
            },
            {
              "id": "w2-2-t4",
              "text": "Verifica: crea un loop di 8 battute che non ripeta semplicemente l’originale; annota licenza."
            }
          ]
        }
      ]
    },
    {
      "id": "m3",
      "title": "L’armonia",
      "weeks": [
        {
          "id": "w3-0",
          "title": "Note, intervalli e scale",
          "goal": "Orientarsi sulla tastiera e collegare suono, distanza e tonalità.",
          "tasks": [
            {
              "id": "w3-0-t0",
              "text": "Ripassa nomi delle note, semitoni, toni, intervalli e scala maggiore/minore naturale."
            },
            {
              "id": "w3-0-t1",
              "text": "Completa il corso Ableton su note e scale."
            },
            {
              "id": "w3-0-t2",
              "text": "Suona Do maggiore, La minore e trasponi una breve melodia."
            },
            {
              "id": "w3-0-t3",
              "text": "Analizza una melodia semplice a orecchio; verifica nel Piano Roll."
            },
            {
              "id": "w3-0-t4",
              "text": "Verifica: riconosci fondamentale, terza e quinta."
            }
          ]
        },
        {
          "id": "w3-1",
          "title": "Triadi e progressioni",
          "goal": "Comprendere maggiore, minore, diminuito e funzione armonica.",
          "tasks": [
            {
              "id": "w3-1-t0",
              "text": "Costruisci triadi diatoniche in Do maggiore e La minore."
            },
            {
              "id": "w3-1-t1",
              "text": "Studia tonica, dominante, tensione e risoluzione senza associare meccanicamente maggiore a felicità."
            },
            {
              "id": "w3-1-t2",
              "text": "Suona tre progressioni con rivolti semplici."
            },
            {
              "id": "w3-1-t3",
              "text": "Crea una progressione malinconica ma non macabra, poi una più tesa."
            },
            {
              "id": "w3-1-t4",
              "text": "Verifica: spiega perché hai scelto l’ultimo accordo."
            }
          ]
        },
        {
          "id": "w3-2",
          "title": "Voicing, settime e colore",
          "goal": "Introduzione all’armonia soul e jazz.",
          "tasks": [
            {
              "id": "w3-2-t0",
              "text": "Studia maj7, m7, 7 e add9; differenza tra accordo e voicing."
            },
            {
              "id": "w3-2-t1",
              "text": "Ascolta Pete Rock e A Tribe Called Quest; riconosci i colori armonici."
            },
            {
              "id": "w3-2-t2",
              "text": "Suona Dm7–G7–Cmaj7 e prova rivolti e note comuni."
            },
            {
              "id": "w3-2-t3",
              "text": "Costruisci due loop con lo stesso basso e voicing diversi."
            },
            {
              "id": "w3-2-t4",
              "text": "Verifica: descrivi come cambia la tensione al cambiare di una nota."
            }
          ]
        },
        {
          "id": "w3-3",
          "title": "Melodia, motivo e bassline",
          "goal": "Costruire una frase coerente senza riempire ogni spazio.",
          "tasks": [
            {
              "id": "w3-3-t0",
              "text": "Studia motivi, ripetizione, variazione, call and response e note di passaggio."
            },
            {
              "id": "w3-3-t1",
              "text": "Ascolta bassline di funk, jazz rap e soul."
            },
            {
              "id": "w3-3-t2",
              "text": "Scrivi un motivo di 2 battute e sviluppalo in 8."
            },
            {
              "id": "w3-3-t3",
              "text": "Componi una bassline che segua e talvolta contrasti il kick; prova registri diversi."
            },
            {
              "id": "w3-3-t4",
              "text": "Verifica: fai freestyle sul loop e togli elementi che ostacolano la voce."
            }
          ]
        }
      ]
    },
    {
      "id": "m4",
      "title": "Boom bap",
      "weeks": [
        {
          "id": "w4-0",
          "title": "Golden Age ed East Coast",
          "goal": "Capire l’evoluzione del suono e dei produttori.",
          "tasks": [
            {
              "id": "w4-0-t0",
              "text": "Leggi In Search of Boom Bap (se disponibile) e Smithsonian."
            },
            {
              "id": "w4-0-t1",
              "text": "Ascolta Paid in Full, Illmatic, The Infamous e 36 Chambers."
            },
            {
              "id": "w4-0-t2",
              "text": "Confronta DJ Premier, Pete Rock, RZA e Havoc: batteria, sample, spazio e texture."
            },
            {
              "id": "w4-0-t3",
              "text": "Ricrea un groove originale con tre scelte timbriche motivate."
            },
            {
              "id": "w4-0-t4",
              "text": "Verifica: identifica almeno due differenze tra produttori."
            }
          ]
        },
        {
          "id": "w4-1",
          "title": "Drums, basso e texture",
          "goal": "Scegliere suoni compatibili e creare profondità.",
          "tasks": [
            {
              "id": "w4-1-t0",
              "text": "Analizza Mass Appeal e Shook Ones Pt. II senza cercare subito preset."
            },
            {
              "id": "w4-1-t1",
              "text": "Studia transienti, layering, tuning delle percussioni e saturazione leggera."
            },
            {
              "id": "w4-1-t2",
              "text": "Costruisci due kit: asciutto e ruvido; confrontali allo stesso volume."
            },
            {
              "id": "w4-1-t3",
              "text": "Aggiungi basso e sample originale; usa EQ solo per risolvere conflitti percepibili."
            },
            {
              "id": "w4-1-t4",
              "text": "Verifica: esporta il beat e ascoltalo anche a basso volume."
            }
          ]
        },
        {
          "id": "w4-2",
          "title": "Progetto boom bap",
          "goal": "Dall’idea all’arrangiamento di una strumentale.",
          "tasks": [
            {
              "id": "w4-2-t0",
              "text": "Definisci mood: notturno, malinconico, teso ma non macabro."
            },
            {
              "id": "w4-2-t1",
              "text": "Crea un loop di 8 battute con piano o sample autorizzato, drums e basso."
            },
            {
              "id": "w4-2-t2",
              "text": "Sviluppa intro, strofa, ritornello e outro; crea variazioni."
            },
            {
              "id": "w4-2-t3",
              "text": "Registra una prova rap e rimuovi ciò che compete con la voce."
            },
            {
              "id": "w4-2-t4",
              "text": "Verifica: esporta e annota tre decisioni riuscite e tre da migliorare."
            }
          ]
        }
      ]
    },
    {
      "id": "m5",
      "title": "Soul rap, jazz rap e R&B",
      "weeks": [
        {
          "id": "w5-0",
          "title": "Dal soul al rap",
          "goal": "Scoprire groove, campioni vocali e strumentazione.",
          "tasks": [
            {
              "id": "w5-0-t0",
              "text": "Ascolta Curtis Mayfield, The Payback, The Blueprint e The College Dropout."
            },
            {
              "id": "w5-0-t1",
              "text": "Confronta sample soul, interpolazione e composizione originale."
            },
            {
              "id": "w5-0-t2",
              "text": "Studia Rhodes, piano, organo, basso elettrico e archi."
            },
            {
              "id": "w5-0-t3",
              "text": "Crea un loop soul con accordi originali e due strati timbrici."
            },
            {
              "id": "w5-0-t4",
              "text": "Verifica: descrivi il ruolo di ogni elemento senza usare la parola “bello”."
            }
          ]
        },
        {
          "id": "w5-1",
          "title": "Jazz rap e armonia",
          "goal": "Imparare a combinare accordi estesi e groove.",
          "tasks": [
            {
              "id": "w5-1-t0",
              "text": "Ascolta The Low End Theory e Pete Rock & CL Smooth."
            },
            {
              "id": "w5-1-t1",
              "text": "Riprendi settime, none, voicing e note comuni."
            },
            {
              "id": "w5-1-t2",
              "text": "Suona un giro jazz semplice e riducilo a un loop di 4 battute."
            },
            {
              "id": "w5-1-t3",
              "text": "Crea un beat con basso melodico, batteria e spazio per la voce."
            },
            {
              "id": "w5-1-t4",
              "text": "Verifica: prova una seconda armonizzazione mantenendo la stessa melodia."
            }
          ]
        },
        {
          "id": "w5-2",
          "title": "Neo-soul e R&B",
          "goal": "Microtiming, atmosfera, fraseggio e dinamica.",
          "tasks": [
            {
              "id": "w5-2-t0",
              "text": "Ascolta D’Angelo Voodoo e J Dilla Donuts; riprendi Dilla Time."
            },
            {
              "id": "w5-2-t1",
              "text": "Analizza pocket, timbro, dinamica e arrangiamento."
            },
            {
              "id": "w5-2-t2",
              "text": "Suona accordi morbidi sull’Akai e modifica velocity e posizione."
            },
            {
              "id": "w5-2-t3",
              "text": "Crea un beat R&B/soul rap con groove umano e un ritornello contrastante."
            },
            {
              "id": "w5-2-t4",
              "text": "Verifica: confronta la tua versione quantizzata con quella suonata."
            }
          ]
        }
      ]
    },
    {
      "id": "m6",
      "title": "Composizione e arrangiamento",
      "weeks": [
        {
          "id": "w6-0",
          "title": "Struttura e transizioni",
          "goal": "Superare il loop infinito.",
          "tasks": [
            {
              "id": "w6-0-t0",
              "text": "Analizza intro, strofe, hook, bridge e outro di tre brani."
            },
            {
              "id": "w6-0-t1",
              "text": "Segna battute e cambi di energia nella Playlist."
            },
            {
              "id": "w6-0-t2",
              "text": "Organizza pattern e crea variazioni con sottrazione, fill e automazioni."
            },
            {
              "id": "w6-0-t3",
              "text": "Arrangia un beat di 2–3 minuti, con sezioni riconoscibili."
            },
            {
              "id": "w6-0-t4",
              "text": "Verifica: ascolta senza guardare la Playlist e annota i punti deboli."
            }
          ]
        },
        {
          "id": "w6-1",
          "title": "Rap, flow e registrazione",
          "goal": "Progettare la strumentale per una voce reale.",
          "tasks": [
            {
              "id": "w6-1-t0",
              "text": "Studia flow, pocket, cadence, delivery, metrica, accenti e pause."
            },
            {
              "id": "w6-1-t1",
              "text": "Scrivi e registra 16 barre su un tuo beat, prova due flow."
            },
            {
              "id": "w6-1-t2",
              "text": "Studia livelli di registrazione, routing e gestione take."
            },
            {
              "id": "w6-1-t3",
              "text": "Modifica l’arrangiamento intorno alla voce; prova automazioni."
            },
            {
              "id": "w6-1-t4",
              "text": "Verifica: confronta beat da solo e con voce; annota la differenza."
            }
          ]
        }
      ]
    },
    {
      "id": "m7",
      "title": "Sound design e mixing",
      "weeks": [
        {
          "id": "w7-0",
          "title": "Timbro e frequenze",
          "goal": "Comprendere sampler, synth, inviluppi e spettro.",
          "tasks": [
            {
              "id": "w7-0-t0",
              "text": "Studia oscillatori, filtri, resonance, ADSR e LFO."
            },
            {
              "id": "w7-0-t1",
              "text": "Esplora FLEX e un sintetizzatore nativo; usa le manopole MIDI."
            },
            {
              "id": "w7-0-t2",
              "text": "Prova EQ sottrattiva, filtri e saturazione su kick, basso e piano."
            },
            {
              "id": "w7-0-t3",
              "text": "Confronta ogni modifica con bypass a livello percepito simile."
            },
            {
              "id": "w7-0-t4",
              "text": "Verifica: scegli il timbro in base all’arrangiamento, non al preset."
            }
          ]
        },
        {
          "id": "w7-1",
          "title": "Dinamica e spazio",
          "goal": "Controllare compressione, riverbero e delay.",
          "tasks": [
            {
              "id": "w7-1-t0",
              "text": "Studia threshold, ratio, attack, release, gain reduction e makeup gain."
            },
            {
              "id": "w7-1-t1",
              "text": "Prova compressione su batteria e voce, ascoltando i transienti."
            },
            {
              "id": "w7-1-t2",
              "text": "Studia send, insert, wet/dry, pre-delay, decay, feedback e stereo."
            },
            {
              "id": "w7-1-t3",
              "text": "Crea un bus riverbero e uno delay; controlla conflitti e profondità."
            },
            {
              "id": "w7-1-t4",
              "text": "Verifica: esporta prima/dopo a volume simile e motiva le scelte."
            }
          ]
        },
        {
          "id": "w7-2",
          "title": "Mix completo",
          "goal": "Bilanciare elementi e preparare un premaster.",
          "tasks": [
            {
              "id": "w7-2-t0",
              "text": "Imposta gain staging, routing, panning e headroom."
            },
            {
              "id": "w7-2-t1",
              "text": "Bilancia volumi prima dei plugin; poi EQ, compressione e spazio se necessari."
            },
            {
              "id": "w7-2-t2",
              "text": "Controlla kick/basso, intelligibilità della voce, mono e compatibilità stereo."
            },
            {
              "id": "w7-2-t3",
              "text": "Confronta con un riferimento a livello simile su più dispositivi."
            },
            {
              "id": "w7-2-t4",
              "text": "Verifica: esporta un mix WAV senza clipping involontario e salva note."
            }
          ]
        }
      ]
    },
    {
      "id": "m8",
      "title": "Mastering e progetto finale",
      "weeks": [
        {
          "id": "w8-0",
          "title": "La tua prima release",
          "goal": "Concludere un progetto originale e valutarne il percorso.",
          "tasks": [
            {
              "id": "w8-0-t0",
              "text": "Studia peak, RMS, LUFS, true peak, dynamic range, limiter, clipping e dithering."
            },
            {
              "id": "w8-0-t1",
              "text": "Confronta un limiter leggero con il premaster senza inseguire un target assoluto."
            },
            {
              "id": "w8-0-t2",
              "text": "Esporta WAV e MP3; controlla inizio/fine, metadati, sample e licenze."
            },
            {
              "id": "w8-0-t3",
              "text": "Completa un beat originale con prova vocale, mix e master; salva il progetto e gli stems."
            },
            {
              "id": "w8-0-t4",
              "text": "Verifica finale: racconta storia, groove, armonia, suoni, arrangiamento e scelte di mix; pianifica il prossimo ciclo."
            }
          ]
        }
      ]
    }
  ],
  "periods": [
    {
      "id": "period0",
      "period": "Prima del 1973",
      "title": "Le radici",
      "description": "Blues, jazz, gospel, soul, funk, spoken word, tradizioni afroamericane e sound system giamaicani. James Brown, Curtis Mayfield, Gil Scott-Heron, The Last Poets."
    },
    {
      "id": "period1",
      "period": "1973–1979",
      "title": "La nascita",
      "description": "Bronx, block party e breakbeat. L’11 agosto 1973, la festa di Cindy Campbell e DJ Kool Herc è una data simbolica. Grandmaster Flash, Afrika Bambaataa, Grand Wizzard Theodore, Sha-Rock e altri pionieri."
    },
    {
      "id": "period2",
      "period": "1979–1985",
      "title": "Old school e primi successi",
      "description": "Dalle feste ai dischi: Sugarhill Gang, Kurtis Blow, Grandmaster Flash & The Furious Five, Run-DMC. Rap sociale, drum machine ed electro."
    },
    {
      "id": "period3",
      "period": "1986–primi anni ’90",
      "title": "Golden Age",
      "description": "Sampling e sperimentazione, tecniche di rima, rap politico, jazz rap e gangsta rap. Eric B. & Rakim, Public Enemy, KRS-One, De La Soul, N.W.A., Queen Latifah, Big Daddy Kane."
    },
    {
      "id": "period4",
      "period": "Primi e metà anni ’90",
      "title": "East Coast e boom bap",
      "description": "Drums incisive, jazz e soul, bassi profondi, storytelling. Nas, Gang Starr, Mobb Deep, Wu-Tang Clan, The Notorious B.I.G., A Tribe Called Quest."
    },
    {
      "id": "period5",
      "period": "Anni ’90",
      "title": "West Coast, Sud e Midwest",
      "description": "G-funk: bassi funk, synth melodici, groove. Dr. Dre, Snoop Dogg, 2Pac, Ice Cube. Outkast e le scene regionali ampliano il linguaggio."
    },
    {
      "id": "period6",
      "period": "Metà ’90–2000",
      "title": "Soul e underground",
      "description": "Microtiming, sample rielaborati, neo-soul. J Dilla, Madlib, MF DOOM, The Roots, Common, Mos Def, Kanye West, 9th Wonder."
    },
    {
      "id": "period7",
      "period": "2000–oggi",
      "title": "Evoluzioni contemporanee",
      "description": "Trap, drill, lo-fi, alternative hip-hop, R&B, elettronica. Storia italiana: posse, scene locali, mainstream e nuove generazioni; approfondimento futuro."
    }
  ],
  "resources": [
    {
      "id": "r0",
      "type": "Libri",
      "title": "Can’t Stop Won’t Stop",
      "author": "Jeff Chang · Italiano · Priorità 1",
      "description": "Storia sociale e culturale dell’hip-hop; prima lettura.",
      "url": "https://shake.it/libri/cant-stop-wont-stop-lincredibile-storia-sociale-dellhip-hop/",
      "image": "https://covers.openlibrary.org/b/isbn/9788888865850-M.jpg?default=false"
    },
    {
      "id": "r1",
      "type": "Libri",
      "title": "Making Beats: The Art of Sample-Based Hip-Hop",
      "author": "Joseph G. Schloss · Inglese · Priorità 1",
      "description": "Estetica, digging, metodi e valori dei produttori sample-based.",
      "url": "https://www.weslpress.org/9780819574817/making-beats/",
      "image": "https://covers.openlibrary.org/b/isbn/9780819574817-M.jpg?default=false"
    },
    {
      "id": "r2",
      "type": "Libri",
      "title": "Dilla Time",
      "author": "Dan Charnas · Inglese · Priorità 2",
      "description": "Biografia, ritmo e percezione del tempo; dopo le basi ritmiche.",
      "url": "https://dillati.me/",
      "image": "https://covers.openlibrary.org/b/isbn/9781250862976-M.jpg?default=false"
    },
    {
      "id": "r3",
      "type": "Libri",
      "title": "Yes Yes Y’all",
      "author": "Jim Fricke e Charlie Ahearn · Inglese · Priorità 2",
      "description": "Storia orale del primo decennio attraverso i protagonisti.",
      "url": "https://www.si.edu/object/siris_sil_714782",
      "image": "https://covers.openlibrary.org/b/isbn/9780306811845-M.jpg?default=false"
    },
    {
      "id": "r4",
      "type": "Serie / Film",
      "title": "Hip-Hop Evolution",
      "author": "Netflix · 4 stagioni",
      "description": "Documentario storico. Inizia dalla stagione 1, episodio 1.",
      "url": "https://www.netflix.com/it-en/title/80141782",
      "image": ""
    },
    {
      "id": "r5",
      "type": "Video",
      "title": "Quick Mix Theory",
      "author": "Grandmaster Flash",
      "description": "Dimostrazione della tecnica di estensione dei break; ricerca per titolo.",
      "url": "https://www.youtube.com/results?search_query=Grandmaster%20Flash%20demonstrates%20Quick%20Mix%20Theory",
      "image": ""
    },
    {
      "id": "r6",
      "type": "Video",
      "title": "Rhythm Roulette: 9th Wonder",
      "author": "Mass Appeal",
      "description": "Osserva come seleziona e trasforma frammenti musicali.",
      "url": "https://www.youtube.com/watch?v=Ce8r9RfK1wk",
      "image": "https://i.ytimg.com/vi/Ce8r9RfK1wk/mqdefault.jpg"
    },
    {
      "id": "r7",
      "type": "Video",
      "title": "Off The Record: N.Y. State of Mind",
      "author": "DJ Premier",
      "description": "Il produttore racconta il lavoro con Nas.",
      "url": "https://www.youtube.com/watch?v=XHqCZ-FeFxY",
      "image": "https://i.ytimg.com/vi/XHqCZ-FeFxY/mqdefault.jpg"
    },
    {
      "id": "r8",
      "type": "Video",
      "title": "DJ Premier: You Know My Steez",
      "author": "Red Bull Music Academy",
      "description": "Digging, Gang Starr, produzioni e identità sonora.",
      "url": "https://www.redbullmusicacademy.com/lectures/dj-premier-you-know-my-steez/",
      "image": ""
    },
    {
      "id": "r9",
      "type": "Archivi",
      "title": "Hip-Hop (R)Evolutions",
      "author": "Smithsonian NMAAHC",
      "description": "Cultura, storia e testimonianze.",
      "url": "https://nmaahc.si.edu/explore/initiatives/hip-hop-revolutions",
      "image": ""
    },
    {
      "id": "r10",
      "type": "Archivi",
      "title": "Hip Hop Collection",
      "author": "Cornell University",
      "description": "Fotografie, volantini, documenti e materiali storici digitalizzati.",
      "url": "https://hiphop.library.cornell.edu/digital-collections/",
      "image": ""
    },
    {
      "id": "r11",
      "type": "Archivi",
      "title": "Hip-Hop and Rap Across the Smithsonian",
      "author": "Smithsonian",
      "description": "Percorso tra le collezioni e le origini.",
      "url": "https://www.si.edu/spotlight/hip-hop-rap",
      "image": ""
    },
    {
      "id": "r12",
      "type": "Archivi",
      "title": "Hip-Hop/Rap",
      "author": "Library of Congress",
      "description": "Storia del genere.",
      "url": "https://www.loc.gov/collections/songs-of-america/articles-and-essays/musical-styles/popular-songs-of-the-day/hip-hop-rap/",
      "image": ""
    },
    {
      "id": "r13",
      "type": "Archivi",
      "title": "In Search of Boom Bap",
      "author": "Red Bull Music Academy",
      "description": "Approfondimento storico sul boom bap; link d’archivio.",
      "url": "https://daily.redbullmusicacademy.com/2013/11/in-search-of-boom-bap/",
      "image": ""
    },
    {
      "id": "r14",
      "type": "Archivi",
      "title": "How the block party became an urban phenomenon",
      "author": "Smithsonian Magazine",
      "description": "Lettura di contesto per le origini.",
      "url": "https://www.smithsonianmag.com/smithsonian-institution/how-the-block-party-became-an-urban-phenomenon-180980560/",
      "image": ""
    },
    {
      "id": "r15",
      "type": "Archivi",
      "title": "An Oral History of Illmatic",
      "author": "XXL",
      "description": "Testimonianze sulla produzione del disco.",
      "url": "https://www.xxlmag.com/making-of-nas-illmatic/",
      "image": ""
    },
    {
      "id": "r16",
      "type": "Corsi",
      "title": "Learning Music",
      "author": "Ableton · Italiano · Gratuito",
      "description": "Ritmo, note, scale, accordi, bassline e struttura; concetti universali.",
      "url": "https://learningmusic.ableton.com/it/",
      "image": ""
    },
    {
      "id": "r17",
      "type": "Manuali",
      "title": "FL Studio: Workflow",
      "author": "Image-Line",
      "description": "Channel Rack, Piano Roll, Playlist, Mixer, export.",
      "url": "https://www.image-line.com/fl-studio-learning-content/fl-studio-online-manual/html/basics_workflow.htm",
      "image": ""
    },
    {
      "id": "r18",
      "type": "Manuali",
      "title": "Edison",
      "author": "Image-Line",
      "description": "Editing, registrazione, selezione e gestione campioni.",
      "url": "https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/plugins/Edison.htm",
      "image": ""
    },
    {
      "id": "r19",
      "type": "Manuali",
      "title": "Slicex",
      "author": "Image-Line",
      "description": "Chopping, marker, playback e manipolazione.",
      "url": "https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/plugins/Slicex.htm",
      "image": ""
    },
    {
      "id": "r20",
      "type": "Manuali",
      "title": "FPC",
      "author": "Image-Line",
      "description": "Drum pads, kit, mapping e velocity.",
      "url": "https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/plugins/FPC.htm",
      "image": ""
    },
    {
      "id": "r21",
      "type": "Manuali",
      "title": "MPK Mini Plus",
      "author": "Akai Professional",
      "description": "Pagina prodotto e risorse per controller, sequencer, clock e MIDI.",
      "url": "https://www.akaipro.com/mpk-mini-plus.html",
      "image": ""
    }
  ],
  "albums": [
    {
      "id": "a0",
      "title": "The Payback",
      "artist": "James Brown",
      "year": 1973,
      "description": "Funk e ritmo"
    },
    {
      "id": "a1",
      "title": "Paid in Full",
      "artist": "Eric B. & Rakim",
      "year": 1987,
      "description": "Loop e flow"
    },
    {
      "id": "a2",
      "title": "It Takes a Nation of Millions to Hold Us Back",
      "artist": "Public Enemy",
      "year": 1988,
      "description": "Collage sonoro"
    },
    {
      "id": "a3",
      "title": "The Low End Theory",
      "artist": "A Tribe Called Quest",
      "year": 1991,
      "description": "Jazz e bassline"
    },
    {
      "id": "a4",
      "title": "The Chronic",
      "artist": "Dr. Dre",
      "year": 1992,
      "description": "G-funk e synth"
    },
    {
      "id": "a5",
      "title": "Mecca and the Soul Brother",
      "artist": "Pete Rock & CL Smooth",
      "year": 1992,
      "description": "Soul e sampling"
    },
    {
      "id": "a6",
      "title": "Enter the Wu-Tang (36 Chambers)",
      "artist": "Wu-Tang Clan",
      "year": 1993,
      "description": "Estetica underground"
    },
    {
      "id": "a7",
      "title": "Illmatic",
      "artist": "Nas",
      "year": 1994,
      "description": "Boom bap e storytelling"
    },
    {
      "id": "a8",
      "title": "The Infamous",
      "artist": "Mobb Deep",
      "year": 1995,
      "description": "Tensione e atmosfera"
    },
    {
      "id": "a9",
      "title": "Moment of Truth",
      "artist": "Gang Starr",
      "year": 1998,
      "description": "Chopping e batterie"
    },
    {
      "id": "a10",
      "title": "Voodoo",
      "artist": "D’Angelo",
      "year": 2000,
      "description": "Neo-soul e groove"
    },
    {
      "id": "a11",
      "title": "The Blueprint",
      "artist": "Jay-Z",
      "year": 2001,
      "description": "Soul sampling"
    },
    {
      "id": "a12",
      "title": "Madvillainy",
      "artist": "Madvillain",
      "year": 2004,
      "description": "Sperimentazione"
    },
    {
      "id": "a13",
      "title": "The College Dropout",
      "artist": "Kanye West",
      "year": 2004,
      "description": "Soul e arrangiamento"
    },
    {
      "id": "a14",
      "title": "Donuts",
      "artist": "J Dilla",
      "year": 2006,
      "description": "Sampling creativo"
    }
  ],
  "assignments": [
    {
      "id": "track0",
      "title": "Funky Drummer",
      "artist": "James Brown",
      "year": 1970,
      "description": "Break di batteria e funk"
    },
    {
      "id": "track1",
      "title": "Apache",
      "artist": "Incredible Bongo Band",
      "year": 1973,
      "description": "Percussioni e breakbeat"
    },
    {
      "id": "track2",
      "title": "Good Times",
      "artist": "Chic",
      "year": 1979,
      "description": "Bassline e groove disco-funk"
    },
    {
      "id": "track3",
      "title": "Rapper’s Delight",
      "artist": "The Sugarhill Gang",
      "year": 1979,
      "description": "Confronta la riesecuzione di Good Times"
    },
    {
      "id": "track4",
      "title": "The Message",
      "artist": "Grandmaster Flash & The Furious Five",
      "year": 1982,
      "description": "Rap e racconto sociale"
    }
  ],
  "workflow": [
    {
      "title": "Digging e audio",
      "tools": "Browser, Edison"
    },
    {
      "title": "Chopping",
      "tools": "Edison, Fruity Slicer, Slicex"
    },
    {
      "title": "Suonare i chop",
      "tools": "Pad, tastiera Akai"
    },
    {
      "title": "Drum programming",
      "tools": "Channel Rack, FPC"
    },
    {
      "title": "Groove",
      "tools": "Piano Roll, velocity, swing"
    },
    {
      "title": "Accordi e bassline",
      "tools": "Piano Roll, strumenti virtuali"
    },
    {
      "title": "Arrangiamento",
      "tools": "Playlist, Pattern, Automation Clips"
    },
    {
      "title": "Mix e registrazione",
      "tools": "Mixer, effetti, routing, Edison"
    },
    {
      "title": "Master e consegna",
      "tools": "Limiter, meter, esportazione WAV/MP3"
    }
  ],
  "glossary": [
    {
      "id": "term0-0",
      "category": "Ritmo",
      "term": "Beat",
      "definition": "Pulsazione; in produzione può indicare anche la strumentale."
    },
    {
      "id": "term0-1",
      "category": "Ritmo",
      "term": "Bar / battuta",
      "definition": "Unità metrica che raggruppa pulsazioni."
    },
    {
      "id": "term0-2",
      "category": "Ritmo",
      "term": "BPM",
      "definition": "Pulsazioni per minuto."
    },
    {
      "id": "term0-3",
      "category": "Ritmo",
      "term": "Downbeat",
      "definition": "Primo movimento di una battuta."
    },
    {
      "id": "term0-4",
      "category": "Ritmo",
      "term": "Backbeat",
      "definition": "Accento ricorrente, spesso su 2 e 4 in 4/4."
    },
    {
      "id": "term0-5",
      "category": "Ritmo",
      "term": "Metrica",
      "definition": "Organizzazione dei movimenti e degli accenti."
    },
    {
      "id": "term0-6",
      "category": "Ritmo",
      "term": "Suddivisione",
      "definition": "Divisione del movimento in parti più piccole."
    },
    {
      "id": "term0-7",
      "category": "Ritmo",
      "term": "Sincope",
      "definition": "Accento o prolungamento che contrasta l’accentazione attesa."
    },
    {
      "id": "term0-8",
      "category": "Ritmo",
      "term": "Swing",
      "definition": "Alterazione sistematica delle suddivisioni temporali."
    },
    {
      "id": "term0-9",
      "category": "Ritmo",
      "term": "Groove",
      "definition": "Sensazione ritmica generata da tempo, accenti, dinamica e interazione."
    },
    {
      "id": "term0-10",
      "category": "Ritmo",
      "term": "Microtiming",
      "definition": "Piccoli scostamenti delle note dalla griglia."
    },
    {
      "id": "term0-11",
      "category": "Ritmo",
      "term": "Quantizzazione",
      "definition": "Allineamento delle note a una griglia, anche parziale."
    },
    {
      "id": "term1-0",
      "category": "Batteria",
      "term": "Kick",
      "definition": "Cassa, spesso riferimento grave del ritmo."
    },
    {
      "id": "term1-1",
      "category": "Batteria",
      "term": "Snare",
      "definition": "Rullante; spesso definisce il backbeat."
    },
    {
      "id": "term1-2",
      "category": "Batteria",
      "term": "Clap",
      "definition": "Battito di mani o suono che lo imita."
    },
    {
      "id": "term1-3",
      "category": "Batteria",
      "term": "Rimshot",
      "definition": "Colpo sul bordo e sulla pelle del rullante."
    },
    {
      "id": "term1-4",
      "category": "Batteria",
      "term": "Hi-hat",
      "definition": "Piatti chiusi/aperti, scandiscono suddivisioni."
    },
    {
      "id": "term1-5",
      "category": "Batteria",
      "term": "Ghost notes",
      "definition": "Note molto leggere che arricchiscono il groove."
    },
    {
      "id": "term1-6",
      "category": "Batteria",
      "term": "Break",
      "definition": "Sezione in cui uno o più strumenti, spesso la batteria, emergono."
    },
    {
      "id": "term1-7",
      "category": "Batteria",
      "term": "Fill",
      "definition": "Variazione ritmica che collega frasi."
    },
    {
      "id": "term1-8",
      "category": "Batteria",
      "term": "Layering",
      "definition": "Sovrapposizione di suoni."
    },
    {
      "id": "term2-0",
      "category": "Sampling",
      "term": "Crate digging",
      "definition": "Ricerca di musica e frammenti da studiare o campionare."
    },
    {
      "id": "term2-1",
      "category": "Sampling",
      "term": "Sample",
      "definition": "Frammento audio registrato."
    },
    {
      "id": "term2-2",
      "category": "Sampling",
      "term": "Chop",
      "definition": "Porzione tagliata da un campione."
    },
    {
      "id": "term2-3",
      "category": "Sampling",
      "term": "Loop",
      "definition": "Frammento ripetuto."
    },
    {
      "id": "term2-4",
      "category": "Sampling",
      "term": "One-shot",
      "definition": "Campione destinato a un singolo evento."
    },
    {
      "id": "term2-5",
      "category": "Sampling",
      "term": "Interpolation",
      "definition": "Riesecuzione di materiale preesistente, distinta dal prelievo diretto dell’audio."
    },
    {
      "id": "term2-6",
      "category": "Sampling",
      "term": "Pitch shifting",
      "definition": "Variazione dell’altezza."
    },
    {
      "id": "term2-7",
      "category": "Sampling",
      "term": "Time stretching",
      "definition": "Variazione della durata senza necessariamente cambiare altezza."
    },
    {
      "id": "term2-8",
      "category": "Sampling",
      "term": "Resampling",
      "definition": "Registrare di nuovo un suono dopo averlo elaborato."
    },
    {
      "id": "term3-0",
      "category": "Armonia",
      "term": "Tonalità",
      "definition": "Sistema di relazioni intorno a un centro tonale."
    },
    {
      "id": "term3-1",
      "category": "Armonia",
      "term": "Intervallo",
      "definition": "Distanza fra due note."
    },
    {
      "id": "term3-2",
      "category": "Armonia",
      "term": "Scala",
      "definition": "Successione ordinata di note."
    },
    {
      "id": "term3-3",
      "category": "Armonia",
      "term": "Triade",
      "definition": "Accordo di tre note, tipicamente sovrapposte per terze."
    },
    {
      "id": "term3-4",
      "category": "Armonia",
      "term": "Settima",
      "definition": "Intervallo o nota aggiunta a una triade per formare un accordo di settima."
    },
    {
      "id": "term3-5",
      "category": "Armonia",
      "term": "Nona",
      "definition": "Intervallo di un’ottava più una seconda."
    },
    {
      "id": "term3-6",
      "category": "Armonia",
      "term": "Rivolto",
      "definition": "Disposizione in cui il basso non è la fondamentale."
    },
    {
      "id": "term3-7",
      "category": "Armonia",
      "term": "Voicing",
      "definition": "Distribuzione delle note di un accordo fra registri e voci."
    },
    {
      "id": "term3-8",
      "category": "Armonia",
      "term": "Modo",
      "definition": "Schema di intervalli e centro musicale."
    },
    {
      "id": "term3-9",
      "category": "Armonia",
      "term": "Dissonanza",
      "definition": "Relazione sonora percepita come instabile in un dato contesto."
    },
    {
      "id": "term3-10",
      "category": "Armonia",
      "term": "Tensione e risoluzione",
      "definition": "Movimento da instabilità verso un senso di stabilità, dipendente dal contesto."
    },
    {
      "id": "term4-0",
      "category": "Composizione",
      "term": "Motivo",
      "definition": "Piccola idea musicale riconoscibile."
    },
    {
      "id": "term4-1",
      "category": "Composizione",
      "term": "Frase",
      "definition": "Unità musicale con un senso di sviluppo."
    },
    {
      "id": "term4-2",
      "category": "Composizione",
      "term": "Progressione",
      "definition": "Successione di accordi."
    },
    {
      "id": "term4-3",
      "category": "Composizione",
      "term": "Riff",
      "definition": "Figura ritmica o melodica ricorrente."
    },
    {
      "id": "term4-4",
      "category": "Composizione",
      "term": "Hook",
      "definition": "Elemento memorabile che cattura l’ascoltatore."
    },
    {
      "id": "term4-5",
      "category": "Composizione",
      "term": "Bassline",
      "definition": "Linea musicale del basso."
    },
    {
      "id": "term4-6",
      "category": "Composizione",
      "term": "Contrappunto",
      "definition": "Relazione tra linee melodiche indipendenti."
    },
    {
      "id": "term5-0",
      "category": "Produzione",
      "term": "MIDI",
      "definition": "Dati di esecuzione e controllo, non audio."
    },
    {
      "id": "term5-1",
      "category": "Produzione",
      "term": "Audio",
      "definition": "Segnale sonoro registrato o generato."
    },
    {
      "id": "term5-2",
      "category": "Produzione",
      "term": "Pattern",
      "definition": "Sequenza musicale riutilizzabile."
    },
    {
      "id": "term5-3",
      "category": "Produzione",
      "term": "Sequencer",
      "definition": "Sistema che organizza eventi nel tempo."
    },
    {
      "id": "term5-4",
      "category": "Produzione",
      "term": "Sampler",
      "definition": "Strumento che riproduce e manipola campioni."
    },
    {
      "id": "term5-5",
      "category": "Produzione",
      "term": "Sintetizzatore",
      "definition": "Strumento che genera e modella suoni."
    },
    {
      "id": "term5-6",
      "category": "Produzione",
      "term": "Oscillatore",
      "definition": "Generatore di segnale periodico."
    },
    {
      "id": "term5-7",
      "category": "Produzione",
      "term": "Envelope / ADSR",
      "definition": "Andamento nel tempo di un parametro: attack, decay, sustain, release."
    },
    {
      "id": "term5-8",
      "category": "Produzione",
      "term": "LFO",
      "definition": "Oscillatore a bassa frequenza per modulazioni."
    },
    {
      "id": "term5-9",
      "category": "Produzione",
      "term": "Automazione",
      "definition": "Variazione programmata di un parametro nel tempo."
    },
    {
      "id": "term5-10",
      "category": "Produzione",
      "term": "Clock",
      "definition": "Riferimento temporale per sincronizzare dispositivi e sequencer."
    },
    {
      "id": "term6-0",
      "category": "Arrangiamento",
      "term": "Intro",
      "definition": "Apertura."
    },
    {
      "id": "term6-1",
      "category": "Arrangiamento",
      "term": "Verse",
      "definition": "Strofa."
    },
    {
      "id": "term6-2",
      "category": "Arrangiamento",
      "term": "Chorus",
      "definition": "Ritornello."
    },
    {
      "id": "term6-3",
      "category": "Arrangiamento",
      "term": "Bridge",
      "definition": "Sezione di contrasto o collegamento."
    },
    {
      "id": "term6-4",
      "category": "Arrangiamento",
      "term": "Outro",
      "definition": "Conclusione."
    },
    {
      "id": "term6-5",
      "category": "Arrangiamento",
      "term": "Transizione",
      "definition": "Passaggio tra sezioni."
    },
    {
      "id": "term6-6",
      "category": "Arrangiamento",
      "term": "Variazione",
      "definition": "Modifica di un elemento ricorrente."
    },
    {
      "id": "term7-0",
      "category": "Mixing",
      "term": "Frequenze",
      "definition": "Componenti spettrali del suono, misurate in Hz."
    },
    {
      "id": "term7-1",
      "category": "Mixing",
      "term": "Gain staging",
      "definition": "Gestione dei livelli lungo la catena del segnale."
    },
    {
      "id": "term7-2",
      "category": "Mixing",
      "term": "Headroom",
      "definition": "Margine prima del limite di picco."
    },
    {
      "id": "term7-3",
      "category": "Mixing",
      "term": "EQ",
      "definition": "Modifica del bilanciamento in frequenza."
    },
    {
      "id": "term7-4",
      "category": "Mixing",
      "term": "Compressione",
      "definition": "Controllo della dinamica tramite riduzione di guadagno."
    },
    {
      "id": "term7-5",
      "category": "Mixing",
      "term": "Saturazione",
      "definition": "Distorsione non lineare che aggiunge armoniche e può modificare la dinamica."
    },
    {
      "id": "term7-6",
      "category": "Mixing",
      "term": "Panning",
      "definition": "Posizionamento sinistra/destra."
    },
    {
      "id": "term7-7",
      "category": "Mixing",
      "term": "Send",
      "definition": "Invio di parte del segnale a un altro canale."
    },
    {
      "id": "term7-8",
      "category": "Mixing",
      "term": "Riverbero",
      "definition": "Simulazione o creazione di riflessioni nello spazio."
    },
    {
      "id": "term7-9",
      "category": "Mixing",
      "term": "Delay",
      "definition": "Ripetizione temporale di un segnale."
    },
    {
      "id": "term8-0",
      "category": "Mastering",
      "term": "Peak",
      "definition": "Massimo livello istantaneo."
    },
    {
      "id": "term8-1",
      "category": "Mastering",
      "term": "RMS",
      "definition": "Misura energetica media del segnale."
    },
    {
      "id": "term8-2",
      "category": "Mastering",
      "term": "LUFS",
      "definition": "Misura standardizzata della loudness percepita."
    },
    {
      "id": "term8-3",
      "category": "Mastering",
      "term": "True peak",
      "definition": "Stima dei picchi anche tra campioni digitali."
    },
    {
      "id": "term8-4",
      "category": "Mastering",
      "term": "Dynamic range",
      "definition": "Differenza tra livelli sonori significativi, secondo la misura adottata."
    },
    {
      "id": "term8-5",
      "category": "Mastering",
      "term": "Limiter",
      "definition": "Processore che limita i picchi."
    },
    {
      "id": "term8-6",
      "category": "Mastering",
      "term": "Clipping",
      "definition": "Troncamento del segnale quando supera una soglia."
    },
    {
      "id": "term8-7",
      "category": "Mastering",
      "term": "Dithering",
      "definition": "Rumore controllato per ridurre distorsioni di quantizzazione quando si riduce la profondità in bit."
    },
    {
      "id": "term9-0",
      "category": "Rap",
      "term": "Flow",
      "definition": "Organizzazione ritmica delle parole."
    },
    {
      "id": "term9-1",
      "category": "Rap",
      "term": "Pocket",
      "definition": "Modo in cui il fraseggio si incastra nel groove."
    },
    {
      "id": "term9-2",
      "category": "Rap",
      "term": "Cadence",
      "definition": "Andamento ritmico e intonativo del fraseggio."
    },
    {
      "id": "term9-3",
      "category": "Rap",
      "term": "Delivery",
      "definition": "Modo in cui il rapper interpreta il testo."
    },
    {
      "id": "term9-4",
      "category": "Rap",
      "term": "Metrica rap",
      "definition": "Organizzazione delle sillabe e degli accenti rispetto alla musica."
    },
    {
      "id": "term9-5",
      "category": "Rap",
      "term": "Pause",
      "definition": "Silenzio deliberato che crea spazio, respiro e tensione."
    }
  ],
  "routes": [
    {
      "id": "home",
      "title": "Dashboard",
      "description": "Riprendi lo studio e controlla i progressi."
    },
    {
      "id": "metodo",
      "title": "Metodo",
      "description": "Cinque discipline e organizzazione settimanale."
    },
    {
      "id": "percorso",
      "title": "Percorso",
      "description": "Moduli, settimane, task e appunti."
    },
    {
      "id": "storia",
      "title": "Storia",
      "description": "Le origini e l’evoluzione dell’hip-hop."
    },
    {
      "id": "biblioteca",
      "title": "Biblioteca",
      "description": "Libri, video, corsi, archivi e manuali."
    },
    {
      "id": "dischi",
      "title": "Discografia",
      "description": "Album fondamentali e ascolti guidati."
    },
    {
      "id": "lab",
      "title": "Studio Lab",
      "description": "Sampling, FL Studio e produzione."
    },
    {
      "id": "glossario",
      "title": "Glossario",
      "description": "Il vocabolario musicale."
    },
    {
      "id": "diario",
      "title": "Diario",
      "description": "Idee, analisi e riflessioni."
    },
    {
      "id": "impostazioni",
      "title": "Impostazioni",
      "description": "Backup e gestione dei progressi."
    }
  ]
};
