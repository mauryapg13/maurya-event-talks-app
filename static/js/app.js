// BigQuery Release Navigator Application Logic

document.addEventListener('DOMContentLoaded', () => {
    // App State
    let releasesData = [];
    let selectedUpdate = null;
    let activeFilter = 'all';
    
    // DOM Elements
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshIcon = document.getElementById('refresh-icon');
    const lastUpdatedText = document.getElementById('last-updated-text');
    const retryBtn = document.getElementById('retry-btn');
    
    const feedLoading = document.getElementById('feed-loading');
    const feedError = document.getElementById('feed-error');
    const errorMessage = document.getElementById('error-message');
    const feedEmpty = document.getElementById('feed-empty');
    const releasesFeed = document.getElementById('releases-feed');
    
    const filterChips = document.querySelectorAll('.filter-chip');
    
    const composerPlaceholder = document.getElementById('composer-placeholder');
    const composerActive = document.getElementById('composer-active');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const tweetBtn = document.getElementById('tweet-btn');
    const deselectBtn = document.getElementById('deselect-btn');
    
    const selectedReleaseDate = document.getElementById('selected-release-date');
    const selectedReleaseType = document.getElementById('selected-release-type');
    const attachmentLinkTitle = document.getElementById('attachment-link-title');
    
    const charCounter = document.getElementById('char-counter');
    const charLimitCircle = document.getElementById('char-limit-circle');
    
    // Character Limit Circle setup
    const ringRadius = 11;
    const ringCircumference = 2 * Math.PI * ringRadius;
    charLimitCircle.style.strokeDasharray = `${ringCircumference} ${ringCircumference}`;
    charLimitCircle.style.strokeDashoffset = ringCircumference;

    // Initialize Application
    init();

    function init() {
        // Fetch releases on load
        fetchReleases(false);
        
        // Event Listeners
        refreshBtn.addEventListener('click', () => fetchReleases(true));
        retryBtn.addEventListener('click', () => fetchReleases(true));
        deselectBtn.addEventListener('click', deselectCurrentUpdate);
        
        // Setup filter selection
        filterChips.forEach(chip => {
            chip.addEventListener('click', (e) => {
                filterChips.forEach(c => c.classList.remove('active'));
                
                // If clicked child element (like the dot), grab the parent button
                const targetChip = e.target.closest('.filter-chip');
                targetChip.classList.add('active');
                
                activeFilter = targetChip.dataset.type;
                renderFeed();
            });
        });
        
        // Live update character counter when typing in composer
        tweetTextarea.addEventListener('input', updateCharCount);
        
        // Tweet button action
        tweetBtn.addEventListener('click', publishTweet);
    }

    // Fetch releases from Flask API
    async function fetchReleases(forceRefresh = false) {
        showLoadingState();
        
        // Add rotation animation to refresh button
        refreshIcon.classList.add('spin-animation');
        const statusDot = document.querySelector('.status-dot');
        statusDot.className = 'status-dot spinning';
        lastUpdatedText.textContent = "Fetching release notes...";
        
        try {
            const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const resData = await response.json();
            
            if (resData.status === 'error') {
                throw new Error(resData.message || "Failed to load release notes.");
            }
            
            releasesData = resData.data.entries || [];
            
            // Format last updated text
            const timestamp = resData.source === 'network' ? new Date() : new Date(resData.data.updated);
            const formattedTime = timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            lastUpdatedText.textContent = `Synced at ${formattedTime}`;
            
            showSuccessState();
            renderFeed();
        } catch (error) {
            console.error("Error fetching release notes:", error);
            showErrorState(error.message);
        } finally {
            refreshIcon.classList.remove('spin-animation');
            statusDot.className = 'status-dot green';
        }
    }

    // Render feed based on filter
    function renderFeed() {
        releasesFeed.innerHTML = '';
        let visibleGroupsCount = 0;
        
        releasesData.forEach((dayGroup) => {
            // Filter updates in this day group
            const filteredUpdates = dayGroup.updates.filter(update => {
                if (activeFilter === 'all') return true;
                return update.type.toLowerCase() === activeFilter.toLowerCase();
            });
            
            // Only render day group if it has matching updates
            if (filteredUpdates.length > 0) {
                visibleGroupsCount++;
                
                const groupEl = document.createElement('div');
                groupEl.className = 'daily-group';
                
                const headerEl = document.createElement('div');
                headerEl.className = 'daily-header';
                headerEl.innerHTML = `
                    <div class="daily-node"></div>
                    <span class="daily-date">${dayGroup.date}</span>
                `;
                
                const listEl = document.createElement('div');
                listEl.className = 'daily-updates';
                
                filteredUpdates.forEach((update) => {
                    const cardEl = document.createElement('div');
                    cardEl.className = 'update-card';
                    
                    // Keep selected class if this card is currently selected
                    if (selectedUpdate && 
                        selectedUpdate.date === dayGroup.date && 
                        selectedUpdate.text_content === update.text_content) {
                        cardEl.classList.add('selected');
                    }
                    
                    // Lowercase type for badge class mapping
                    const typeClass = update.type.toLowerCase();
                    
                    cardEl.innerHTML = `
                        <div class="card-top">
                            <span class="category-badge badge-${typeClass}">${update.type}</span>
                            <div class="select-indicator">
                                <i class="fa-solid fa-check"></i>
                            </div>
                        </div>
                        <div class="card-body">
                            ${update.html_content}
                        </div>
                    `;
                    
                    // Card click listener
                    cardEl.addEventListener('click', () => {
                        // Toggle select or select new
                        if (selectedUpdate && 
                            selectedUpdate.date === dayGroup.date && 
                            selectedUpdate.text_content === update.text_content) {
                            deselectCurrentUpdate();
                        } else {
                            selectUpdate({
                                date: dayGroup.date,
                                link: dayGroup.link,
                                type: update.type,
                                text_content: update.text_content
                            });
                        }
                    });
                    
                    listEl.appendChild(cardEl);
                });
                
                groupEl.appendChild(headerEl);
                groupEl.appendChild(listEl);
                releasesFeed.appendChild(groupEl);
            }
        });
        
        if (visibleGroupsCount === 0) {
            releasesFeed.classList.add('hidden');
            feedEmpty.classList.remove('hidden');
        } else {
            feedEmpty.classList.add('hidden');
            releasesFeed.classList.remove('hidden');
        }
    }

    // Select release note and set composer
    function selectUpdate(updateObj) {
        selectedUpdate = updateObj;
        
        // Re-render feed cards to update selection styling
        const cards = document.querySelectorAll('.update-card');
        cards.forEach(card => card.classList.remove('selected'));
        
        // Find and select target element in DOM
        renderFeed();
        
        // Fill details in composer pane
        selectedReleaseDate.textContent = updateObj.date;
        selectedReleaseType.textContent = updateObj.type;
        attachmentLinkTitle.textContent = `BigQuery Release Notes - ${updateObj.date}`;
        
        // Generate prefilled text
        const defaultText = formatTweetText(updateObj);
        tweetTextarea.value = defaultText;
        
        // Show active composer UI
        composerPlaceholder.classList.add('hidden');
        composerActive.classList.remove('hidden');
        
        // Update character count progress ring
        updateCharCount();
    }

    // Deselect active release note
    function deselectCurrentUpdate() {
        selectedUpdate = null;
        composerActive.classList.add('hidden');
        composerPlaceholder.classList.remove('hidden');
        
        // Remove selection highlights
        renderFeed();
    }

    // Generate tweet text within Twitter limits
    function formatTweetText(updateObj) {
        // X.com character limit: 280
        // URL takes 23 characters natively
        // Space separating text and URL: 1 char
        // Total text buffer = 280 - 24 = 256 characters available for prefix + body
        
        const prefix = `BigQuery Update [${updateObj.date}] - ${updateObj.type}: `;
        const maxBodyLength = 256 - prefix.length;
        
        let bodyText = updateObj.text_content.replace(/\s+/g, ' ').trim();
        
        if (bodyText.length > maxBodyLength) {
            bodyText = bodyText.substring(0, maxBodyLength - 3) + '...';
        }
        
        return `${prefix}${bodyText}`;
    }

    // Update progress ring and counter for characters
    function updateCharCount() {
        const textLen = tweetTextarea.value.length;
        const limit = 280;
        const remaining = limit - textLen;
        
        charCounter.textContent = remaining;
        
        // Ring offset calculation
        const percent = Math.min(100, (textLen / limit) * 100);
        const offset = ringCircumference - (percent / 100 * ringCircumference);
        charLimitCircle.style.strokeDashoffset = offset;
        
        // Styling warning states
        if (remaining < 0) {
            charCounter.classList.add('warning');
            charLimitCircle.style.stroke = '#ef4444'; // Red
            tweetBtn.disabled = true;
        } else if (remaining <= 20) {
            charCounter.classList.add('warning');
            charLimitCircle.style.stroke = '#fca5a5'; // Soft red/yellow
            tweetBtn.disabled = false;
        } else {
            charCounter.classList.remove('warning');
            charLimitCircle.style.stroke = '#87BAC3'; // Normal theme teal
            tweetBtn.disabled = false;
        }
    }

    // Open Twitter Web Intent
    function publishTweet() {
        if (!selectedUpdate) return;
        
        const tweetText = tweetTextarea.value;
        const tweetUrl = selectedUpdate.link;
        
        const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(tweetUrl)}`;
        window.open(intentUrl, '_blank');
    }

    // UI Loading/Success/Error State toggles
    function showLoadingState() {
        feedLoading.classList.remove('hidden');
        feedError.classList.add('hidden');
        feedEmpty.classList.add('hidden');
        releasesFeed.classList.add('hidden');
    }

    function showSuccessState() {
        feedLoading.classList.add('hidden');
        feedError.classList.add('hidden');
    }

    function showErrorState(msg) {
        feedLoading.classList.add('hidden');
        releasesFeed.classList.add('hidden');
        feedEmpty.classList.add('hidden');
        
        errorMessage.textContent = msg || "Could not retrieve the BigQuery Release feed.";
        feedError.classList.remove('hidden');
    }
});
