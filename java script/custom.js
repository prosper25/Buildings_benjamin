// Benjamin Internal - Custom Hotspot JavaScript
// Works with Benjamin internal version design

// Global variables
var routername = 'Benjamin';
var historySearchInitialized = false;
var promoCheckInitialized = false;
var voucherActionButtonsInitialized = false;

// Friendly package name mapping
function formatPackageName(name) {
    var map = {
        '7days2': '1 Week',
        '30days2': '1 Month'
    };
    var key = (name || '').toLowerCase();
    // Exact map match first
    if (map[key]) return map[key];

    // If profile ends with '2' treat display name as without the trailing 2
    var strippedKey = key;
    var displayName = name || '';
    if (/2$/.test(key)) {
        strippedKey = key,slice(0, -1);
        displayName = displayName.slice(0, -1);
    }

    // Check mapping for stripped key
    if (map[strippedKey]) return map[strippedKey];
    if (strippedKey.includes('1days')) return displayName.replace(/1days/i, '1 Day');
    if (strippedKey.includes('days')) return displayName.replace(/(\d+)days/gi, '$1 Days');
    if (strippedKey.includes('hours')) return displayName.replace(/(\d+)hours/gi, '$1 Hours');
    if (strippedKey.includes('minutes')) return displayName.replace(/(\d+)minutes/gi, '$1 Minutes');
    return displayName;
}

// Check if jQuery is loaded
if (typeof jQuery === 'undefined') {
    console.error('jQuery is not loaded!');
    var script = document.createElement('script');
    script.src = 'js/jquery.min.js';
    document.head.appendChild(script);
}

// Initialize page on load
$(document).ready(function() {
    routername = $('#routerInfo').data('routername') || 'Benjamin';
    loadPackages();
    initVoucherActionButtons();

    // Handle package purchase buttons -click only (touchstart causes modal to open during scroll)
    $(document).on('click', '.package-btn', function(e) {
        e.preventDefault();
        e.stopPropagation();

        var packageName = $(this).data('package');
        var amount = $(this).data('price');

        var displayName = formatPackageName(packageName);

        $('#packageName').val(packageName);
        $('#packageprice').val(amount);
        $('#packageDuration').val(packageName);

        $('#summaryPackage').text(displayName);
        $('#summaryPrice').text('UGX ' + parseInt(amount).toLocaleString() + '/=');

        $('#phoneNumber').val('');
        $('#networkDetection').hide();
        $('#paymentForm :input').prop('disabled', false);
        $('#spinner').hide();

        if (typeof openPaymentModal === 'function') {
            openPaymentModal();
        }
    });

    // Phone number network detection
    $(document).on('input', '#phoneNumber', function() {
        var phoneNumber = $(this).val().replace(/\D/g, '');
        var networkDetection = $('#networkDetection');
        var detectedNetwork = $('#detectedNetwowrk');

        if (phoneNumber.length >= 3) {
            var prefix = phoneNumber.substring(0, 3);

            if (['077', '078', '076', '031'].includes(prefix)) {
                detectedNetwork.removeClass().addClass('network-badge mtn').text('MTN Mobile Money');
                networkDetection.show();
            } else if (['070', '075', '074', '020', '025'].includes(prefix)) {
                detectedNetwork.removeClass().addClass('network-badge airtel').text('Airtel Money');
                networkDetection.show();
            } else {
                detectedNetwork.removeClass().addClass('network-badge unknown').text('Unknown Network');
                networkDetection.show();
            }
        } else {
            networkDetection.hide();
        }
    });

    // Handle payment buttons
    $(document).on('click touchstart', '#buyForSelf, #buyForAnother', function(e) {
        e.preventDefault();
        e.stopPropagation();

        // Prevent duplicate requests while spinner is active
        if ($('#spinner').is(':visible')) return;

        if (e.type === 'touchstart') {
            $(this).data('touched', true);
        } else if (e.type === 'click' && $(this).data('touched')) {
            $(this).removeData('touched');
            return false;
        }

        var actionType = this.id;
        var phoneNumber = $('#phoneNumber').val();
        var packageprice = $('#packagePrice').val();

        if (!phoneNumber || phoneNumber.length < 10) {
            alert('Please enter a valid phone number');
            return;
        }

        //Disable buttons and show spinner
        $('#buyForSelf, #buyForAnother').prop('disabled', true).css('opacity', '0.6');
        $('#paymentForm :input').prop('disabled', true);
        $('#spinner').show();

        $.ajax({
            url: 'https://hspotagent.com/api/pay',
            method: 'POST',
            timeout: 30000,
            data: {
                routername: routername,
                amount: packageprice,
                payerNumber: phoneNumber
            },
            success: function(response) {
                if (response.transaction_id) {
                    pollCheckUserAdded(response.transaction_id, actionType);
                } else {
                    handlePaymentFailure('Transaction initiation failed.');
                }
            },
            error: function(xhr, status, error) {
                var errorMessage = 'An error occurred while initiating payment.';
                if (status === 'timeout') {
                    errorMessage = 'Request timed out. Please check your connection and try again.';
                } else if (xhr.status === 0) {
                    errorMessage = 'Network error. Please check your internet connection.';
                }
                handlePaymentFailure(errorMessage);
            }
        });
    });
});

// Load packages from API
function loadPackages() {
    $.ajax({
        url: 'https://hspotagent.com/api/packages',
        method: 'GET',
        timeout: 15000,
        data: { routername: routername },
        success: function(response) {
            var packageList = $('#package-list');
            packageList.empty();

            var currency = response.currency || 'UGX';
            var rate = response.exchange_rate || 1;
            var packages = response.packages || response;
            if (packages.length > 0) {
                // Define VIP packages (explicit list) and treat any profile ending with '2' as VIP
                var vipSet = { '7days2': true, '30days2': true, '1days': true };

                // Helper to detect VIP: either in vipSet or ends with '2'
                function isVipProfile(profile) {
                    if (!profile) return false;
                    var p = profile.toLowerCase();
                    return vipSet[p] === true || /2$/.test(p);
                }

                // Separate into VIP and non-VIP
                var nonVip = [];
                var vipPackages = [];

                packages.forEach(function(pkg) {
                    if (isVipProfile(pkg.profile)) {
                        vipPackages.push(pkg);
                    } else {
                        nonVip.push(pkg);
                    }
                });

                // Sort each group by amount in ascending order
                nonVip.sort(function(a, b){
                    var amountA = parseInt(a.amount) || 0;
                    var amountB = parseInt(b.amount) || 0;
                    return amountA - amountB;
                });

                vipPackages.sort(function(a, b) {
                    var amountA = parseInt(a.amount) || 0;
                    var amountB = parseInt(b.amount) || 0;
                    return amountA - amountB;
                });

                //Combine: non-VIP first, then VIP
                var allPackages = nonVip.concat(vipPackages);

                allPackages.forEach(function(pkg) {
                    var friendly = formatPackageName(pkg.profile);
                    var amount = Math.round(parseInt(pkg.amount) * rate).toLocaleString();
                    var isVip = isVipProfile(pkg.profile);
                    var badgeHtml = isVip ? ' <span class="vip-badge">&#x1F4A0; VIP</span>' : '';

                    packageList.append(
                        '<div class="package-title">' +
                            '<span class="package-name">' + friendly + badgeHtml + '</span>' +
                            '<span class="package-price">' + currency + ' ' + amount + '</span>' +
                            '<button class="package-btn" type="button" ' +
                                'data-package="' + pkg.profile + '" ' +
                                'data-price="' + pkg.amount + '" ' +
                                'style="touch-action: manipulation;">Buy</buttons>' +
                        '</div>'    
                    );
                });
            } else {
                packageList.html('<div class="package-title"><span>No packages avaialable.</span></div>');
            }
        },
        error: function(xhr, status) {
            var msg = 'Failed to load packages.';
            if (status === 'timeout') msg = 'Loading packages timed out. Refresh the page.';
            else if (xhr.status === 0) msg = 'Network error loading packages.';
            $('#package-list').html('div class="package-title"><span>No packages available.</span></div>');
        }
    });
}

// Helper: escape HTML
function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Helper: set button busy state
function setBusy($btn, busy, busyText, idleText) {
    var $spinner =$btn.find('.cp-spinner');
    var $text = $btn.find('.btn-text');
    if (busy) {
        $spinner.removeClass('cp-hidden');
        $btn.prop('disabled', true);
        if ($text.length) $text.text(busyText);
    } else {
        $spinner.addClass('cp-hidden');
        $btn.prop('disabled', false);
        if ($text.length) $text.text(idleText);
    }
}

// Voucher History Search
function initHistorySearch() {
    if ($('#history-search-form').length === 0) return;
    if (historySearchInitialized) return;
    historySearchInitialized = true;

    $('#history-search-form').on('submit', function(e) {
        e.preventDefault();
        var phone = ($('#history-phone').val() || '').trim();
        var $btn = $('#history-search-btn');
        $('#history-results').html('');
        setBusy($btn, true, 'Searching...', 'Search History');

        $.ajax({
            url: 'https://hspotagent.com/api/voucher/history',
            method: 'POST',
            data: { phone: phone, router_name: routername },
            success: function(response) {
                setBusy($btn, false, 'Searching...', 'Search History');
                if (response && response.success && Array.isArray(response.data) && response.data.length > 0) {
                    var html = '';
                    response.data.forEach(function(item) {
                        html += '<div class="cp-card">' +
                            '<div class="cp-card-title">' + escapeHtml(item.profile) + '</div>' +
                            '<div class="cp-card-meta"><strong>Voucher:</strong> ' + escapeHtml(item.voucher) + '</div>' +
                            '<div class="cp-card-meta"><strong>Amount:</strong> ' + escapeHtml(item.currency + ' ' + Number(item.amount || 0).toLocaleString()) + '</div>' +
                            '<div class="cp-card-meta"><strong>Purchased:</strong> ' + escapeHtml(item.created_at_human || item.created_at || '') + '</div>' +
                            '<div class="cp-card-actions">' +
                                '<button type="button" class="cp-btn cp-btn-primary history-login-btn" data-voucher="' + escapeHtml(item.voucher) + '">Login</button>' +
                            '</div>' +
                        '</div>';
                    });
                    $('#history-results').html(html);
                } else {
                    $('#history-results').html('<div class="cp-alert cp-alert-info">No voucher history found for this phone number.</div>');
                }
            },
            error: function(xhr) {
                setBusy($btn, false, 'Searching...', 'Search History');
                var message = 'An error occurred while searching history.';
                if (xhr && xhr.responseJSON && xhr.responseJSON.message) message = xhr.responseJSON.message;
                $('#history-results').html('<div class="cp-alert cp-alert-danger">' + escapeHtml(message) + '</div>');
            }
        });
    });
}

// Promo Checker
function initPromoChecker() {
    if ($('#promo-search-form').length === 0) return;
    if (promoCheckerInitialized) return;
    promoCheckerInitialized = true;

    $('#promo-search-form').on('submit', function(e) {
        e.preventDefault();
        var phone = ($('#promo-phone').val() || '').trim();
        var $btn = $('#promo-search-btn');
        $('#promo-results').html('');
        setBusy($btn, true, 'Checking...', 'Check Promo');

        $.ajax({
            url: 'https://hspotagent.com/api/voucher/check-promo',
            method: 'POST',
            data: { phone: phone, router_name: routername },
            success: function(response) {
                setBusy($btn, false, 'Checking...', 'Check Promo');

                if (response && response.promo_enabled === false) {
                    $('#promo-results').html('<div class="cp-alert cp-alert-warn">Promo feature is currently not available.</div>');
                    return;
                }

                if (response && response.success && Array.isArray(response.data) && response.data.length > 0) {
                    var html = '<div class="cp-alert cp-alert-info"><strong>Congratulations!</strong> You have earned free voucher(s):</div>';
                    response.data.forEach(function(promo) {
                        html += '<div class="cp-card">' +
                            '<div class="cp-card-title">' + escapeHtml(promo.profile) + ' - FREE!</div>' +
                            '<div class="cp-card-meta"><strong>Voucher:</strong> ' + escapeHtml(promo.voucher) + '</div>' +
                            '<div class="cp-card-meta"><small>You made ' + escapeHtml(promo.purchases_made) + ' purchases (' + escapeHtml(promo.purchases_required) + ' required)</small></div>' +
                            '<div class="cp-card-actions">' +
                                '<button type="button" class="cp-btn cp-btn-success promo-login-btn" data-voucher="' + escapeHtml(promo.voucher) + '">Login Now</button>' +
                                '<button type="button" class="cp-btn cp-btn-outline copy-voucher-btn" data-voucher="' + escapeHtml(promo.voucher) + '">Copy Voucher</button>' +
                            '</div>' +
                        '</div>';
                    });
                    $('#promo-results').html(html);
                    return;
                }

                if (response && response.status === 'vouchers_unavailable' && Array.isArray(response.qualified_profiles)) {
                    var html = '<div class="cp-alert cp-alert-warn"><strong>Qualification complete!</strong> Vouchers are temporarily unavailable.</div>';
                    response.qualified_profiles.forEach(function(p) {
                        var statusMessage = p.already_claimed ? 'Already claimed' : 'No vouchers in stock';
                        html += '<div class="cp-card"><div class="cp-card-title">' + escapeHtml(p.profile) + '</div><div class="cp-card-meta">QUALIFIED - ' + escapeHtml(statusMessage) + '</div></div>';
                    });
                    $('#promo-results').html(html);
                    return;
                }

                // Progress display
                var html = '<div class="cp-alert cp-alert-info"><strong>Your Promo Progress</strong> - keep buying to unlock free vouchers.</div>';
                var profiles = Array.isArray(response && response.all_profiles) ? response.all_profiles : [];
                if (profiles.length > 0) {
                    profiles.forEach(function(p) {
                        var made = Number(p.purchases_made || 0);
                        var required = Number(p.purchases_required || 0);
                        var needed = Number(p.purchases_needed || Math.max(required - made, 0));
                        var pct = required > 0 ? Math.max(0, Math.min(100, Math.round((made / required) * 100))) : 0;
                        html += '<div class="cp-card">' +
                            '<div class="cp-card-title">' + escapeHtml(p.profile) + '</div>' +
                            '<div class="cp-card-meta"><strong>' + made + '/' + required + '</strong> purchases</div>' +
                            '<div class="cp-progress"><div class="cp-progress-bar" style="width:' + pct + '%"></div></div>' +
                            '<div class="cp-card-meta">' + (needed > 0 ? ('Buy ' + needed + ' more to earn a FREE voucher!') : 'Target reached!') + '</div>' +
                        '</div>';
                    });
                    $('#promo-results').html(html);
                    return;
                }

                if (response && response.closest_promo) {
                    var p = response.closest_promo;
                    var made = Number(p.purchases_made || 0);
                    var required = Number(p.purchases_required || 0);
                    var needed = Number(p.purchases_needed || 0);
                    var pct = required > 0 ? Math.max(0, Math.min(100, Math.round((made / required) * 100))) : 0;
                    html += '<div class="cp-card">' +
                        '<div class="cp-card-title">' + escapeHtml(p.profile) + '</div>' +
                        '<div class="cp-card-meta"><strong>' + made + '/' + required + '</strong> purchases</div>' +
                        '<div class="cp-progress"><div class="cp-progress-bar" style="width:' + pct + '%"></div></div>' +
                        '<div class="cp-card-meta">Just ' + needed + ' more purchase(s) to get a free voucher!</div>' +
                    '</div>';
                    $('#promo-results').html(html);
                    return;
                }

                $('#promo-results').html('<div class="cp-alert cp-alert-info">No promo vouchers found yet.</div>');
            },
            error: function(xhr) {
                setBusy($btn, false, 'Checking...', 'Check Promo');
                var message = 'An error occurred while checking promo.';
                if (xhr && xhr.responseJSON && xhr.responseJSON.message) message = xhr.responseJSON.message;
                $('#promo-results').html('<div class="cp-alert cp-alert-danger">' + escapeHtml(message) + '</div>');
            }
        });
    });
}

// Switch to voucher tab and login
function switchToVoucherAndLogin(voucher) {
    $('#voucher-username').val(voucher);
    $('#voucher-password').val(voucher);

    // Click the Voucher tab
    var voucherTab = document.querySelector('.tab-btn[onclick*="voucher"]');
    if (voucherTab) voucherTab.click();

    setTimeout(function() {
        if (typeof doVoucherLogin === 'function') {
            doVoucherLogin();
        } else {
            document.getElementById('voucher-login').submit();
        }
    }, 250);
}

// Copy text to clipboard
function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text);
    }
    return new Promise(function(resolve, reject) {
        try {
            var $temp = $('<input>');
            $('body').append($temp);
            $temp.val(text).select();
            document.execCommand('copy');
            $temp.remove();
            resolve();
        } catch (e) { reject(e); }
    });
}

// Initialize voucher action buttons (history login, promo login, copy)
function initVoucherActionButtons() {
    if (voucherActionButtonsInitialized) return;
    voucherActionButtonsInitialized = true;

    $(document).on('click', '.history-login-btn', function() {
        var voucher = $(this).data('voucher');
        if (voucher) switchToVoucherAndLogin(voucher);
    });

    $(document).on('click', '.promo-login-btn', function() {
        var voucher = $(this).data('voucher');
        if (voucher) switchToVoucherAndLogin(voucher);
    });

    $(document).on('click', '.copy-voucher-btn', function() {
        var voucher = String($(this).data('voucher') || '');
        if (!voucher) return;
        var $btn = $(this);
        var original = $btn.text();
        $btn.text('Copying...').prop('disabled', true);
        copyText(voucher)
            .then(function() {
                $btn.text('Copied!');
                setTimeout(function() { $btn.text(original).prop('disabled', false); }, 1500);
            })
            .catch(function() {
                $btn.text('Failed');
                setTimeout(function() { $btn.text(original).prop('disabled', false); }, 1500);
            });
    });
}

// Payment polling
function pollCheckUserAdded(transactionId, actionType) {
    var attempts = 0;
    var maxAttempts = 20;

    var interval = setInterval(function() {
        if (attempts >= maxAttempts) {
            clearInterval(interval);
            handlePaymentFailure('This took too long, probably payment failed. Please try again.');
            return;
        }
        $.ajax({
            url: 'https://hspotagent.com/api/checkuseradded',
            method: 'POST',
            data: { transaction_id: transactionId },
            success: function(response) {
                if (response) {
                    clearInterval(interval);
                    handlePaymentSuccess(response, actionType);
                }
            },
            error: function() { /* keep polling */ }
        });
        attempts++;
    }, 2000);
}

function handlePaymentSuccess(response, actionType) {
    $('#spinner').hide();
    $('#paymentForm :input').prop('disabled', false);

    try {
        if (typeof closePaymentModal === 'function') closePaymentModal();
    } catch (e) {}

    if (actionType === 'buyForSelf') {
        var voucher = response;
        // Set input values FIRST (critical path)
        $('#voucher-username').val(voucher);
        $('#voucher-password').val(voucher);
        // Persist for page-reload fallback (non-critical, may fail in captive portal webviews)
        if (typeof setVoucherStorage === 'function') {
            setVoucherStorage('pending-voucher', voucher);
            setVoucherStorage('pending-voucher-mode', 'username');
        } else {
            try {
                localStorage.setItem('pending-voucher', voucher);
                localStorage.setItem('pending-voucher-mode', 'username');
            } catch(e) {}
        }
        // Switch to voucher tab
        var vTab = document.querySelector('.tab-btn[onclick*="voucher"]');
        if (vTab) vTab.click();
        // Submit via CHAP if available, otherwise native form submit
        if (typeof doVoucherLogin === 'function') {
            doVoucherLogin();
        } else {
            document.getElementById('voucher-login').submit();
        }
    } else if (actionType === 'buyForAnother') {
        alert('Provide the following voucher to the user: ' + response);
    }
}

function handlePaymentFailure(message) {
    $('#spinner').hide();
    $('#paymentForm :input').prop('disabled', false);
    $('#buyForSelf, #buyForAnother').prop('disabled', false).css('opacity', '1');

    try {
        if (typeof closePaymentModal === 'function') closePaymentModal();
    } catch (e) {}

    alert(message);
}


