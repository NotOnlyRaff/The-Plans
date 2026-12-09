# Sprint 07.D · THE BREAK — misure locali

Build Vite con Node 24 su Windows. Base confrontata: build di `dev` a `105616b`, prima di THE BREAK. I valori sono l’output Vite in kB decimali.

| Risorsa | Base | Branch | Caricamento |
|---|---:|---:|---|
| JavaScript iniziale | 563,60 / 177,01 gzip | 564,24 / 177,22 gzip | Home |
| CSS iniziale | 107,38 / 24,09 gzip | 107,63 / 24,12 gzip | Home |
| BreakWorld JS e CSS | — | circa 65 kB JS e 11 kB CSS | World Shell, su ingresso in THE BREAK |
| BreakLab JS e CSS | — | circa 75 kB JS e 4 kB CSS | Solo nei laboratori |
| Corpo giradischi e disco | — | 137.004 byte in totale | Portale |

La home cresce di circa 0,64 kB JS non compressi. Il catalogo è servito dall’API a richiesta, senza entrare nel JavaScript della home. Le forme d’onda richiedono un’azione di selezione e gli archivi strutturati sono caricati per tipo o con paginazione. Il giradischi trasforma il disco attraverso CSS, con movimento ridotto disponibile. Nel laboratorio, i timer audio e i listener vengono rimossi quando si lascia la vista. Le letture FFT si aggiornano a circa 30 fotogrammi/s al massimo e si sospendono quando la pagina è nascosta.

Le misure sono di build e il collaudo di interazione è stato svolto in Chrome headless. Restano da misurare latenza percepita e timing su hardware fisico e carichi estremi. I warning dimensionali di Vite sull’indice e sul 3D di Body erano già presenti.
