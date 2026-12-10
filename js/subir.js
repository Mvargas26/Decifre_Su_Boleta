document.addEventListener('DOMContentLoaded', () => {
    // Configurar worker de PDF.js
    if (window.pdfjsLib) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }

    const periodLabel = document.getElementById('period-label');
    const dropZone = document.getElementById('drop-zone');
    const pdfInput = document.getElementById('pdf-input');
    const fileInfo = document.getElementById('file-info');
    const fileNameSpan = document.getElementById('file-name');
    const btnAnalyze = document.getElementById('btn-analyze');
    const btnBack = document.getElementById('btn-back');
    const errorMsg = document.getElementById('error-msg');

    // Elementos de progreso
    const progressContainer = document.getElementById('progress-container');
    const progressStatus = document.getElementById('progress-status');
    const progressPercent = document.getElementById('progress-percent');
    const progressFill = document.getElementById('progress-fill');

    // Recuperar período
    const savedPeriodo = sessionStorage.getItem('boletaPeriodo');
    if (!savedPeriodo) {
        window.location.href = 'index.html';
        return;
    }

    const periodoConfig = JSON.parse(savedPeriodo);

    function formatReadableDate(isoStr) {
        const [y, m, d] = isoStr.split('-');
        return `${d}/${m}/${y}`;
    }

    periodLabel.innerHTML = `Boleta <strong>${periodoConfig.boletaMonth}</strong> &bull; Corte: <strong>${formatReadableDate(periodoConfig.startDate)}</strong> al <strong>${formatReadableDate(periodoConfig.endDate)}</strong>`;

    let selectedFile = null;

    function handleFile(file) {
        errorMsg.style.display = 'none';
        progressContainer.classList.remove('active');
        
        if (file && file.type === 'application/pdf') {
            selectedFile = file;
            fileNameSpan.textContent = file.name;
            fileInfo.classList.add('active');
            btnAnalyze.classList.add('ready');
        } else {
            selectedFile = null;
            fileInfo.classList.remove('active');
            btnAnalyze.classList.remove('ready');
            errorMsg.style.display = 'block';
        }
    }

    pdfInput.addEventListener('change', (e) => handleFile(e.target.files[0]));

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    // Función auxiliar para actualizar barra y dar tiempo visual fluido
    function updateProgress(percent, statusText) {
        progressFill.style.width = `${percent}%`;
        progressPercent.textContent = `${percent}%`;
        progressStatus.textContent = statusText;
    }

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // Procesamiento real del PDF con barra de progreso animada
    btnAnalyze.addEventListener('click', async () => {
        if (!selectedFile) return;

        // Bloquear controles mientras procesa
        btnAnalyze.classList.remove('ready');
        btnAnalyze.textContent = 'Procesando...';
        dropZone.classList.add('disabled');
        btnBack.style.pointerEvents = 'none';
        progressContainer.classList.add('active');

        try {
            updateProgress(15, 'Cargando archivo PDF...');
            await sleep(300);

            const arrayBuffer = await selectedFile.arrayBuffer();
            updateProgress(40, 'Extrayendo páginas del comprobante...');
            await sleep(300);

            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            let fullText = '';

            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(' ');
                fullText += `\n--- PAGINA ${i} ---\n` + pageText;
                
                const stepPercent = 40 + Math.round((i / pdf.numPages) * 35);
                updateProgress(stepPercent, `Leyendo página ${i} de ${pdf.numPages}...`);
                await sleep(250);
            }

            updateProgress(85, 'Clasificando turnos y horas extras...');
            await sleep(350);

            // Guardamos el texto crudo extraído para procesarlo en la vista del calendario
            sessionStorage.setItem('boletaRawText', fullText);

            updateProgress(100, '¡Boleta descifrada con éxito!');
            await sleep(450);

            // Redirigir a la vista del calendario
            window.location.href = 'calendario.html';

            // Listo para redirigir a calendario.html en el siguiente paso
            alert(`Lectura completada (${pdf.numPages} páginas leídas).\nEn el siguiente paso abriremos calendario.html con tus datos.`);
            
            // Restaurar botón por si deseas volver a probar antes de crear calendario.html
            btnAnalyze.textContent = 'Analizar Boleta';
            btnAnalyze.classList.add('ready');
            dropZone.classList.remove('disabled');
            btnBack.style.pointerEvents = 'auto';

        } catch (err) {
            console.error(err);
            progressContainer.classList.remove('active');
            errorMsg.textContent = '❌ Ocurrió un error al leer el PDF. Verifica que no esté dañado o protegido con contraseña.';
            errorMsg.style.display = 'block';
            btnAnalyze.textContent = 'Analizar Boleta';
            btnAnalyze.classList.add('ready');
            dropZone.classList.remove('disabled');
            btnBack.style.pointerEvents = 'auto';
        }
    });
});